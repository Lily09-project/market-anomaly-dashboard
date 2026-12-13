from __future__ import annotations

import json
from pathlib import Path
import sys
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from experiment import FOLDS, INPUTS, panel, summarize


def main():
    data_dir, out = map(Path,sys.argv[1:])
    output = {}
    for market, name in INPUTS.items():
        frame, dates, _ = panel(data_dir/name)
        current = {}
        for task, filename in (("variance_5d","variance_5d"), ("drawdown_5d","drawdown_5d")):
            file = out/f"{market}-{filename}.csv.gz"
            pred = pd.read_csv(file, parse_dates=["date"],dtype={"symbol":"string"})
            if task == "drawdown_5d":
                rows = []
                for quarter in FOLDS:
                    split = dates.searchsorted(quarter.start_time)
                    test = frame[frame.date.dt.to_period("Q").eq(quarter)]
                    if test.empty:
                        continue
                    train = frame[frame.position + 5 < split]
                    model = make_pipeline(StandardScaler(), LogisticRegression(C=.5,max_iter=400))
                    p = model.fit(train[["log_v20"]],train[task]).predict_proba(test[["log_v20"]])[:,1]
                    rows.append(test[["date","symbol"]].assign(vol_logistic=p))
                pred = pred.merge(pd.concat(rows),on=["date","symbol"],validate="one_to_one")
                current[task] = summarize(pred,task,"vol_logistic")
            else:
                current[task] = {base:summarize(pred,task,base) for base in ("v5","v20","ewma","har_ridge")}
                floor = pred.copy()
                columns = ["v5","v20","ewma","har_ridge","boosting"]
                floor[columns] = floor[columns].clip(lower=1e-6)
                current[task]["floor_10bps"] = summarize(floor,task,"ewma")
        output[market] = current
    (out/"sensitivity.json").write_text(json.dumps(output,indent=2,allow_nan=False),encoding="utf-8")


if __name__ == "__main__":
    main()
