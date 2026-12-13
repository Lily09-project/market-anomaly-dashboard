from __future__ import annotations

import hashlib
import json
from pathlib import Path
import sys

import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import HistGradientBoostingRegressor, HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import roc_auc_score, balanced_accuracy_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

INPUTS = {"TW": "expanded_cleaned.csv", "US": "us.csv"}
FOLDS = pd.period_range("2024Q1", "2026Q4", freq="Q")
SEED = 42
FEATURES = ["ret1","ret5","ret20","v1","v5","v20","v60","drawdown","ratio","market_ret","market_vol"]
TASKS = {"return_1d": 1, "up_1d": 1, "variance_5d": 5, "drawdown_5d": 5}
EPS = 1e-10


def panel(path):
    raw = pd.read_csv(path, usecols=["date","symbol","close"], dtype={"symbol":"string"})
    raw["date"] = pd.to_datetime(raw["date"], format="%Y-%m-%d")
    if raw.duplicated(["date", "symbol"]).any():
        raise ValueError(f"Duplicate symbol-date rows in {path}")
    if not (np.isfinite(raw["close"]).all() and raw["close"].gt(0).all()):
        raise ValueError(f"Invalid closing prices in {path}")
    close = raw.pivot(index="date",columns="symbol",values="close").sort_index()
    r = np.log(close).diff()
    sq = r.pow(2)
    get = lambda x: x.stack()
    market_ret = r.mean(axis=1)
    frame = pd.DataFrame({
        "ret1": get(r), "ret5": get(np.log(close).diff(5)), "ret20": get(np.log(close).diff(20)),
        "v1": get(sq), "v5": get(sq.rolling(5).mean()), "v20": get(sq.rolling(20).mean()),
        "v60": get(sq.rolling(60).mean()),
        "drawdown": get(np.log(close / close.rolling(20).max())),
        "ewma": get(sq.ewm(alpha=.06, adjust=False, min_periods=20).mean()),
        "return_1d": get(np.expm1(r.shift(-1))),
        "variance_5d": get(sq.rolling(5).mean().shift(-5)),
        "forward_loss": get((close.shift(-1).iloc[::-1].rolling(5).min().iloc[::-1] / close) - 1),
    }).dropna()
    frame["up_1d"] = frame.return_1d.gt(0).astype(int)
    frame["drawdown_5d"] = frame.forward_loss.le(-.03).astype(int)
    frame["ratio"] = np.log((frame.v5 + EPS) / (frame.v60 + EPS))
    for x in ["v1","v5","v20","v60"]:
        frame[f"log_{x}"] = np.log(frame[x] + EPS)
    frame["market_ret"] = frame.index.get_level_values("date").map(market_ret)
    frame["market_vol"] = frame.index.get_level_values("date").map(np.log(market_ret.pow(2).rolling(20).mean()+EPS))
    frame = frame.dropna().reset_index()
    offsets = pd.Series(np.arange(len(close)), index=close.index)
    frame["position"] = frame.date.map(offsets)
    audit = {"sha256":hashlib.sha256(path.read_bytes()).hexdigest(),"symbols":close.shape[1],"sessions":len(close),"rows":len(raw),
             "first":str(close.index[0].date()),"last":str(close.index[-1].date()),"missing_slots":int(close.isna().sum().sum()),
             "min_rows_per_symbol":int(close.count().min()),"max_rows_per_symbol":int(close.count().max()),
             "latest_symbol_count":int(close.iloc[-1].count()),"zero_returns":int(r.eq(0).sum().sum())}
    return frame, close.index, audit


def fit_models(train, test, target):
    feats = [f"log_{c}" if c in {"v1","v5","v20","v60"} else c for c in FEATURES]
    x, xt = train[feats], test[feats]
    y = train[target]
    if target in {"up_1d","drawdown_5d"}:
        empirical = train.groupby("symbol")[target].mean()
        base = test.symbol.map(empirical).fillna(y.mean()).to_numpy()
        result = {"historical_rate":base}
        models = {
            "logistic":make_pipeline(StandardScaler(), LogisticRegression(C=.5, max_iter=400)),
            "boosting":HistGradientBoostingClassifier(max_iter=100,max_leaf_nodes=15,min_samples_leaf=80,l2_regularization=2,random_state=SEED,early_stopping=False),
        }
        for name, model in models.items():
            result[name] = model.fit(x,y).predict_proba(xt)[:,1]
        return result
    if target == "return_1d":
        result = {"zero":np.zeros(len(test)), "historical_mean":test.symbol.map(train.groupby("symbol")[target].mean()).fillna(y.mean()).to_numpy()}
        model = make_pipeline(StandardScaler(), Ridge(alpha=20))
        result["ridge"] = model.fit(x,y).predict(xt)
        model = HistGradientBoostingRegressor(loss="absolute_error",max_iter=100,max_leaf_nodes=15,min_samples_leaf=80,l2_regularization=2,early_stopping=False,random_state=SEED)
        result["boosting"] = model.fit(x,y).predict(xt)
        return result
    result = {c:test[c].clip(lower=EPS).to_numpy() for c in ["v5","v20","ewma"]}
    log_y = np.log(y.clip(lower=EPS))
    cols = ["log_v1","log_v5","log_v20"]
    model = make_pipeline(StandardScaler(), Ridge(alpha=20)).fit(train[cols],log_y)
    smearing = np.mean(np.exp(log_y - model.predict(train[cols])))
    result["har_ridge"] = np.exp(model.predict(test[cols])) * smearing
    model = HistGradientBoostingRegressor(max_iter=100,max_leaf_nodes=15,min_samples_leaf=80,l2_regularization=2,early_stopping=False,random_state=SEED).fit(x,log_y)
    smearing = np.mean(np.exp(log_y - model.predict(x)))
    result["boosting"] = np.exp(model.predict(xt)) * smearing
    return result


def metrics(task, actual, pred):
    if task == "return_1d":
        return {"mae":np.abs(actual - pred), "rmse":(actual - pred)**2}
    if task == "variance_5d":
        return {"qlike":np.log(pred)+actual/pred,"vol_mae":np.abs(np.sqrt(actual)-np.sqrt(pred))}
    p = np.clip(pred,1e-6,1-1e-6)
    return {"brier":(actual-p)**2,"logloss":-actual*np.log(p)-(1-actual)*np.log1p(-p)}


def bootstrap(daily, rng):
    # Resample trading-day blocks within calendar year, keeping all stock outcomes paired.
    draws = np.zeros(3000)
    count = 0
    for _, part in daily.groupby(daily.index.year):
        values = part.to_numpy()
        size = len(values)
        starts = rng.integers(0,size,size=(len(draws),(size+19)//20))
        index = ((starts[:,:,None]+np.arange(20))%size).reshape(len(draws),-1)[:,:size]
        draws += values[index].sum(axis=1)
        count += size
    return np.quantile(draws/count,[.025,.975]).tolist()


def summarize(pred, task, base):
    actual = pred.actual.to_numpy()
    models = [c for c in pred.columns if c not in {"date","symbol","actual"}]
    per_model = {}
    losses = {name:metrics(task,actual,pred[name].to_numpy()) for name in models}
    for name, scores in losses.items():
        primary = next(iter(scores))
        grouped = pd.DataFrame({"date":pred.date,"delta":scores[primary]-losses[base][primary]}).groupby("date").delta.mean()
        annual = {str(year):float(group.mean()) for year,group in grouped.groupby(grouped.index.year)}
        quarterly = grouped.groupby(grouped.index.to_period("Q")).mean()
        item = {key:float(np.sqrt(score.mean()) if key=="rmse" else score.mean()) for key,score in scores.items()}
        item.update(delta_day_mean=float(grouped.mean()),ci95=bootstrap(grouped,np.random.default_rng(SEED)),annual_delta=annual,positive_quarters=int((quarterly < 0).sum()),quarters=len(quarterly))
        if task in {"up_1d","drawdown_5d"}:
            item["auc"] = float(roc_auc_score(actual,pred[name]))
            item["balanced_accuracy"] = float(balanced_accuracy_score(actual,pred[name].ge(.5)))
        per_model[name] = item
    return {"rows":len(pred),"days":pred.date.nunique(),"first":str(pred.date.min().date()),"last":str(pred.date.max().date()),
            "symbols":pred.symbol.nunique(),"base":base,"actual_mean":float(actual.mean()),"models":per_model}


def main():
    data_dir, out = map(Path,sys.argv[1:])
    out.mkdir(exist_ok=True,parents=True)
    provenance = json.loads((data_dir / "refresh.json").read_text(encoding="utf-8"))
    result = {"versions":{"numpy":np.__version__,"pandas":pd.__version__,"sklearn":sklearn.__version__}, "markets":{}}
    for market, filename in INPUTS.items():
        frame, dates, audit = panel(data_dir/filename)
        if audit["last"] != provenance["source_cutoffs"][market]:
            raise ValueError(f"{market} input cutoff does not match refresh metadata")
        if audit["sha256"] != provenance["output_sha256"][market]:
            raise ValueError(f"{market} input hash does not match refresh metadata")
        outcome = {"audit":audit,"tasks":{}}
        for target,h in TASKS.items():
            folds = []
            for quarter in FOLDS:
                split = dates.searchsorted(quarter.start_time)
                test = frame[frame.date.dt.to_period("Q").eq(quarter)]
                if test.empty:
                    continue
                train = frame[frame.position + h < split]
                if train.empty or train.date.max() >= test.date.min() or (train.position + h).max() >= split:
                    raise ValueError(f"Invalid training window for {market} {target} {quarter}")
                predictions = fit_models(train,test,target)
                folds.append(test[["date","symbol",target]].rename(columns={target:"actual"}).assign(**predictions))
            pred = pd.concat(folds,ignore_index=True)
            base = "zero" if target == "return_1d" else "v20" if target == "variance_5d" else "historical_rate"
            scores = summarize(pred,target,base)
            outcome["tasks"][target] = scores
            pred.to_csv(out/f"{market}-{target}.csv.gz",index=False,compression={"method":"gzip","mtime":0})
            print(market,target,{name:round(v["delta_day_mean"],6) for name,v in scores["models"].items()},flush=True)
        result["markets"][market] = outcome
    (out/"results.json").write_text(json.dumps(result,indent=2,allow_nan=False),encoding="utf-8")


if __name__ == "__main__":
    main()
