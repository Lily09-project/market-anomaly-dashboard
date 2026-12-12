from datetime import datetime, time, timezone

import numpy as np
import pandas as pd
import pytest

from scripts.verify_market_snapshot import verify, verify_taiwan_alignment
from src.analytics.volatility_forecast import _inputs, market_forecast
from src.fetch_finmind import _last_closed_date


def test_release_rejects_stale_taiwan_alignment():
    forecast = {"volatility": {"tw": {"as_of": "2026-12-11"}}}
    quotes = {"status": "ok", "trade_date": "2026-12-11"}
    verify_taiwan_alignment(forecast, quotes, {"range": {"end": "2026-12-11"}})
    with pytest.raises(ValueError, match="common-calendar"):
        verify_taiwan_alignment(forecast, quotes, {"range": {"end": "2026-12-02"}})
    with pytest.raises(ValueError, match="exchange closing"):
        verify_taiwan_alignment(forecast, {**quotes, "trade_date": "2026-12-14"}, {"range": {"end": "2026-12-11"}})


def test_inputs_skip_missing_target_and_use_next_close_for_execution():
    dates = pd.bdate_range("2025-01-02", periods=60)
    prices = pd.DataFrame({"date": dates, "symbol": "2330", "close": np.arange(60, dtype=float) + 100})
    prices.loc[27, "close"] = np.nan
    rows, _ = _inputs(prices)
    signal = rows.set_index("position")
    assert pd.isna(signal.loc[24, "actual"])
    assert signal.loc[24, "execution_return"] == pytest.approx(130 / 125 - 1)
    assert not signal.loc[26, "execution_fill"]
    assert signal.loc[26, "execution_return"] == 0.0
    assert pd.isna(signal.loc[59, "execution_return"])


def test_forecast_with_short_validation_uses_only_baseline():
    dates = pd.bdate_range("2024-01-02", periods=550)
    values = 100 * np.exp(np.cumsum(np.resize([.015, -.01], len(dates))))
    prices = pd.DataFrame({"date": dates.strftime("%Y-%m-%d"), "symbol": "2330", "close": values})
    result = market_forecast(prices, {})
    assert result["status"] == "ewma"
    row, = result["rows"]
    assert row["volatility"] == row["baseline_volatility"]


def test_market_release_rejects_unclosed_date_and_regression():
    now = datetime(2026, 12, 11, 7, tzinfo=timezone.utc)
    assert _last_closed_date("America/New_York", time(16), now) == "2026-12-10"
    assert _last_closed_date("Asia/Taipei", time(13, 30), now) == "2026-12-11"
    taiwan = {"as_of": "2026-12-11", "status": "har_ridge", "rows": [{"symbol": "2330"}]}
    usa = {"as_of": "2026-12-10", "status": "ewma", "rows": [{"symbol": "AAPL"}]}
    payload = {"is_simulated": False, "us_requested": 1, "volatility": {"tw": taiwan, "us": usa}}
    verify(payload, {}, now)
    with pytest.raises(ValueError, match="regressed"):
        verify(payload, {"us": [{"as_of": "2026-12-11"}]}, now)
    usa["as_of"] = "2026-12-11"
    with pytest.raises(ValueError, match="completed session"):
        verify(payload, {}, now)
