"""Five-session realized variance, with a frozen quarterly walk-forward protocol."""
from __future__ import annotations

import numpy as np
import pandas as pd

HORIZON = 5
FLOOR = 1e-6  # 10 bps of daily volatility
HOLDOUT_START = "2026-01-01"
FEATURES = ["v1", "v5", "v20"]


def _fit(train: pd.DataFrame):
    x = np.log(train[FEATURES].to_numpy() + 1e-10)
    y = np.log(train["actual"].clip(lower=FLOOR).to_numpy())
    center, scale = x.mean(axis=0), x.std(axis=0)
    scale[scale < 1e-12] = 1
    x = (x - center) / scale
    intercept = y.mean()
    weights = np.linalg.solve(x.T @ x + 20 * np.eye(len(FEATURES)), x.T @ (y - intercept))
    smearing = np.exp(y - (intercept + x @ weights)).mean()
    return center, scale, intercept, weights, smearing


def _predict(rows: pd.DataFrame, model) -> np.ndarray:
    center, scale, intercept, weights, smearing = model
    x = np.log(rows[FEATURES].to_numpy() + 1e-10)
    return np.maximum(np.exp(intercept + ((x - center) / scale) @ weights) * smearing, FLOOR)


def _inputs(prices: pd.DataFrame) -> tuple[pd.DataFrame, pd.DatetimeIndex]:
    close = prices.assign(date=pd.to_datetime(prices["date"])).pivot(index="date", columns="symbol", values="close").sort_index()
    returns = np.log(close).diff()
    squared = returns.pow(2)
    entry = close.shift(-1)
    exit_mark = close.ffill().shift(-(HORIZON + 1))
    settled = pd.Series(np.arange(len(close)) + HORIZON + 1 < len(close), index=close.index)
    execution_return = (exit_mark / entry - 1).where(entry.notna(), 0.).where(settled, axis=0)
    rows = pd.DataFrame({
        "v1": squared.stack(),
        "v5": squared.rolling(5).mean().stack(),
        "v20": squared.rolling(20).mean().stack(),
        "baseline": squared.ewm(alpha=.06, adjust=False, min_periods=20, ignore_na=True).mean().clip(lower=FLOOR).stack(),
        "actual": squared.rolling(HORIZON).mean().shift(-HORIZON).stack(),
        "execution_return": execution_return.stack(),
        "execution_fill": entry.notna().stack(),
        "exit_mark_only": (entry.notna() & close.shift(-(HORIZON + 1)).isna()).stack(),
    }).dropna(subset=[*FEATURES, "baseline"]).reset_index()
    rows["position"] = close.index.get_indexer(rows["date"])
    return rows, close.index


def _confidence(daily: pd.Series) -> tuple[float, float]:
    values = daily.to_numpy()
    size = len(values)
    rng = np.random.default_rng(42)
    starts = rng.integers(0, size, size=(3000, (size + 19) // 20))
    blocks = ((starts[:, :, None] + np.arange(20)) % size).reshape(len(starts), -1)[:, :size]
    return tuple(float(x) for x in np.quantile(values[blocks].mean(axis=1), [.025, .975]))


def _strategy(rows: pd.DataFrame) -> dict:
    """Non-overlapping five-session holds, executed one close after the signal."""
    traded = rows.loc[(rows.position - rows.position.min()).mod(HORIZON).eq(0)].copy()
    traded = traded.dropna(subset=["execution_return"])
    if traded.empty:
        return {}
    result = {}
    for name, col in (("model", "model"), ("ewma", "baseline"), ("full_exposure", None)):
        exposure = np.minimum(1., .015 / np.sqrt(traded[col].to_numpy())) if col else np.ones(len(traded))
        # Each independent hold is opened and closed; 15 bps per side.
        net = exposure * (traded.execution_return.to_numpy() - .003 * traded.execution_fill.to_numpy())
        portfolio = pd.Series(net, index=traded.date).groupby(level=0).mean()
        equity = np.r_[1., np.cumprod(1. + portfolio)]
        result[name] = {
            "periods": len(portfolio),
            "unfilled_entries": int((~traded.execution_fill.astype(bool)).sum()),
            "marked_exits": int(traded.exit_mark_only.sum()),
            "net_return": round(float(equity[-1] - 1), 6),
            "max_drawdown": round(float((equity / np.maximum.accumulate(equity) - 1).min()), 6),
            "annualized_volatility": round(float(portfolio.std(ddof=0) * np.sqrt(252 / HORIZON)), 6),
        }
    return result


def market_forecast(prices: pd.DataFrame | None, names: dict[str, str]) -> dict:
    if prices is None or prices.empty:
        return {"status": "unavailable", "as_of": None, "rows": [], "backtest": None}
    rows, dates = _inputs(prices)
    latest = dates[-1].date().isoformat()
    validation = rows.dropna(subset=["actual"])
    holdout = pd.Timestamp(HOLDOUT_START)
    quarters = dates[dates >= holdout].to_period("Q").unique()[-4:]
    predictions = []
    for quarter in quarters:
        split = dates.searchsorted(quarter.start_time)
        train = validation.loc[validation.position + HORIZON < split]
        test = rows.loc[rows.date.dt.to_period("Q").eq(quarter)]
        if train.date.nunique() < 252 or not test.actual.notna().any():
            continue
        predictions.append(test.assign(model=_predict(test, _fit(train))))
    backtest = None
    approved = False
    if predictions:
        predicted = pd.concat(predictions, ignore_index=True)
        scored = predicted.dropna(subset=["actual"]).copy()
        scored["model_loss"] = np.log(scored.model) + scored.actual / scored.model
        scored["baseline_loss"] = np.log(scored.baseline) + scored.actual / scored.baseline
        daily = (scored.model_loss - scored.baseline_loss).groupby(scored.date).mean()
        interval = _confidence(daily)
        quarter_losses = daily.groupby(daily.index.to_period("Q")).mean()
        # Publish only when the upper endpoint is below zero and most quarters improve.
        approved = len(daily) >= 126 and len(quarter_losses) >= 3 and interval[1] < 0 and (quarter_losses < 0).mean() > .5
        backtest = {
            "from": daily.index[0].date().isoformat(),
            "to": daily.index[-1].date().isoformat(),
            "days": len(daily), "observations": len(scored),
            "model_qlike": round(float(scored.model_loss.mean()), 6),
            "baseline_qlike": round(float(scored.baseline_loss.mean()), 6),
            "delta": round(float(daily.mean()), 6),
            "ci95": [round(x, 6) for x in interval],
            "quarters_won": int((quarter_losses < 0).sum()), "quarters": len(quarter_losses),
            "model_vol_mae": round(float(np.abs(np.sqrt(scored.actual) - np.sqrt(scored.model)).mean()), 8),
            "baseline_vol_mae": round(float(np.abs(np.sqrt(scored.actual) - np.sqrt(scored.baseline)).mean()), 8),
            "strategy": _strategy(predicted),
        }
    current = rows.loc[rows.position.eq(len(dates) - 1)].copy()
    if current.empty:
        return {"status": "unavailable", "as_of": latest, "rows": [], "backtest": backtest}
    current["selected"] = _predict(current, _fit(validation)) if approved else current.baseline
    return {
        "status": "har_ridge" if approved else "ewma",
        "as_of": latest,
        "backtest": backtest,
        "rows": [
            {"symbol": str(row.symbol), "name": names.get(row.symbol, row.symbol),
             "volatility": round(float(np.sqrt(row.selected)), 8),
             "baseline_volatility": round(float(np.sqrt(row.baseline)), 8)}
            for row in current.itertuples(index=False)
        ],
    }
