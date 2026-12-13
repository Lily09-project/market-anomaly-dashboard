"""Next-session return forecast with chronological, walk-forward evaluation."""
from __future__ import annotations

import numpy as np
import pandas as pd

LOOKBACK = 20
MIN_TRAIN = 252
EVALUATION_LIMIT = 252
MIN_EVALUATION = 63
REFIT_EVERY = 21
RIDGE_PENALTY = 20.0


def _fit(x: np.ndarray, y: np.ndarray):
    center = x.mean(axis=0)
    scale = x.std(axis=0)
    scale[scale < 1e-12] = 1.0
    standardized = (x - center) / scale
    intercept = y.mean()
    weights = np.linalg.solve(
        standardized.T @ standardized + RIDGE_PENALTY * np.eye(x.shape[1]),
        standardized.T @ (y - intercept),
    )
    return center, scale, intercept, weights


def _predict(features: np.ndarray, model) -> np.ndarray:
    center, scale, intercept, weights = model
    return intercept + (features - center) / scale @ weights


def forecast_one(group: pd.DataFrame, calendar: dict[str, int]) -> dict | None:
    """Use adjusted close only, with no features from after the origin close."""
    dates = group["date"].tolist()
    close = group["close"].to_numpy(dtype=float)
    if len(close) < LOOKBACK + MIN_TRAIN + MIN_EVALUATION + 1 or not np.all(np.isfinite(close) & (close > 0)):
        return None
    log_close = np.log(close)
    daily = np.diff(log_close)
    origins = np.arange(LOOKBACK, len(close))
    features = np.column_stack([
        log_close[origins] - log_close[origins - lag] for lag in (1, 5, LOOKBACK)
    ] + [np.lib.stride_tricks.sliding_window_view(daily, LOOKBACK).std(axis=1)])
    sessions = np.array([calendar[date] for date in dates])
    continuous = sessions[origins] - sessions[origins - LOOKBACK] == LOOKBACK
    if not continuous[-1]:
        return None
    valid = continuous[:-1] & (np.diff(sessions)[origins[:-1]] == 1)
    x = features[:-1][valid]
    y = np.expm1(daily[origins[:-1]][valid])
    target_dates = np.array(dates)[origins[:-1][valid] + 1]
    start = max(MIN_TRAIN, len(y) - EVALUATION_LIMIT)
    if len(y) - start < MIN_EVALUATION:
        return None
    predictions = np.empty(len(y) - start)
    for begin in range(start, len(y), REFIT_EVERY):
        end = min(begin + REFIT_EVERY, len(y))
        # At the first origin of a block the previous target close is known.
        predictions[begin - start:end - start] = _predict(x[begin:end], _fit(x[:begin], y[:begin]))
    actual = y[start:]
    estimate = float(_predict(features[-1:], _fit(x, y))[0])
    return {
        "as_of": dates[-1],
        "forecast_return": round(estimate, 8),
        "mae": round(float(np.mean(np.abs(actual - predictions))), 8),
        "baseline_mae": round(float(np.mean(np.abs(actual))), 8),
        "evaluation_from": str(target_dates[start]),
        "evaluation_to": str(target_dates[-1]),
        "evaluation_n": len(actual),
    }


def forecast_rows(prices: pd.DataFrame, names: dict[str, str]) -> list[dict]:
    if prices.empty:
        return []
    calendar = {date: index for index, date in enumerate(sorted(prices["date"].unique()))}
    rows = []
    for symbol, group in prices.sort_values("date", kind="stable").groupby("symbol", sort=True):
        result = forecast_one(group, calendar)
        if result is not None:
            rows.append({"symbol": str(symbol), "name": names.get(symbol, symbol), **result})
    return rows
