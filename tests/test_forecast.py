from __future__ import annotations

import numpy as np
import pandas as pd

from src.analytics.forecast import forecast_rows


def test_forecast_uses_recent_holdout_and_compares_to_zero_return():
    dates = pd.bdate_range("2021-01-04", periods=650).strftime("%Y-%m-%d")
    returns = np.resize([0.02, -0.02], len(dates))
    series = pd.DataFrame({"date": dates, "close": 100 * np.exp(returns.cumsum()), "symbol": "AAPL"})

    result, = forecast_rows(series, {"AAPL": "Apple"})
    assert result["as_of"] == dates[-1]
    assert result["evaluation_from"] == dates[-252]
    assert result["evaluation_to"] == dates[-1]
    assert result["evaluation_n"] == 252
    assert result["mae"] < result["baseline_mae"]
    assert result["forecast_return"] > 0


def test_forecast_omits_symbol_with_recent_missing_session():
    dates = pd.bdate_range("2021-01-04", periods=650).strftime("%Y-%m-%d")
    series = pd.DataFrame({"date": dates, "close": 100.0, "symbol": "AAPL"})
    complete = series.assign(symbol="MSFT")
    results = forecast_rows(pd.concat([series.drop(index=648), complete]), {})
    assert [result["symbol"] for result in results] == ["MSFT"]
