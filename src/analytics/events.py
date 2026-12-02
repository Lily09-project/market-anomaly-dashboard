"""Anomaly days and an event study of what happens after them.

An anomaly day is a return whose robust z-score, measured against the
previous 60 trading days only (median and MAD, so the window is causal), is
beyond the threshold. Abnormal returns use the mean-adjusted model: the
return minus the stock's average return over an estimation window that ends
before the event window starts. Cumulative abnormal returns (CAR) are
averaged across events and given a percentile-bootstrap 95% interval by
resampling dates when event dates are available.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

LOOKBACK = 60
Z_THRESHOLD = 5.0
MAD_TO_SD = 1.4826
WINDOW = (-5, 10)
ESTIMATION = (-120, -11)
BOOTSTRAP_DRAWS = 2000


def robust_z(returns: pd.Series, lookback: int = LOOKBACK) -> pd.Series:
    """z-score of each return against the median and MAD of the previous `lookback` days."""
    median = returns.rolling(lookback, min_periods=lookback // 3).median().shift(1)
    mad = returns.rolling(lookback, min_periods=lookback // 3).apply(
        lambda window: float(np.nanmedian(np.abs(window - np.nanmedian(window)))),
        raw=True,
    ).shift(1) * MAD_TO_SD
    return (returns - median) / mad.where(mad > 0)


def anomaly_days(returns: pd.Series, threshold: float = Z_THRESHOLD) -> pd.Series:
    """Boolean mask of anomaly days."""
    return robust_z(returns).abs() > threshold


def abnormal_returns(returns: np.ndarray, event_index: int, window: tuple[int, int] = WINDOW, estimation: tuple[int, int] = ESTIMATION) -> np.ndarray | None:
    """Mean-adjusted abnormal returns over the event window, or None if the windows do not fit."""
    start, end = event_index + window[0], event_index + window[1]
    est_start, est_end = event_index + estimation[0], event_index + estimation[1]
    if est_start < 0 or end >= len(returns):
        return None
    baseline = returns[est_start : est_end + 1]
    baseline = baseline[~np.isnan(baseline)]
    if baseline.size < 20:
        return None
    return returns[start : end + 1] - baseline.mean()


@dataclass
class EventStudy:
    offsets: list[int]
    mean_car: list[float]
    low: list[float]
    high: list[float]
    post_offsets: list[int]
    post_car: list[float]
    post_low: list[float]
    post_high: list[float]
    n_events: int
    n_event_days: int


def _bootstrap(paths: np.ndarray, groups: np.ndarray, sizes: np.ndarray, draws: int, rng: np.random.Generator) -> tuple[list[float], list[float], list[float]]:
    mean = paths.mean(axis=0).tolist()
    if len(sizes) < 2:
        missing = [float("nan")] * paths.shape[1]
        return mean, missing, missing.copy()
    totals = np.zeros((len(sizes), paths.shape[1]))
    np.add.at(totals, groups, paths)
    picks = rng.integers(0, len(sizes), size=(draws, len(sizes)))
    boot = totals[picks].sum(axis=1) / sizes[picks].sum(axis=1)[:, None]
    return mean, np.quantile(boot, 0.025, axis=0).tolist(), np.quantile(boot, 0.975, axis=0).tolist()


def study(abnormal: list[np.ndarray], window: tuple[int, int] = WINDOW, draws: int = BOOTSTRAP_DRAWS, seed: int = 0, *, dates: list[str] | None = None) -> EventStudy:
    """Average CAR across events, resampling whole dates for the interval.

    Each draw averages all events from the sampled dates, including repeated
    dates, so dates with multiple events retain their event weight. With no
    dates supplied, resample individual events for the legacy comparison.

    ``mean_car`` accumulates from the start of the window (it includes the
    event day itself); ``post_car`` accumulates from the day after the event,
    which is the part an investor could actually have traded on.
    """
    offsets = list(range(window[0], window[1] + 1))
    post_offsets = [o for o in offsets if o > 0]
    if dates is not None and len(dates) != len(abnormal):
        raise ValueError("Each event must have one date.")
    if not abnormal:
        nan, post_nan = [float("nan")] * len(offsets), [float("nan")] * len(post_offsets)
        return EventStudy(offsets, nan, nan, nan, post_offsets, post_nan, post_nan, post_nan, 0, 0)
    ar = np.vstack(abnormal)
    if dates is None:
        groups, sizes = np.arange(len(ar)), np.ones(len(ar), dtype=int)
    else:
        _, groups, sizes = np.unique(dates, return_inverse=True, return_counts=True)
    rng = np.random.default_rng(seed)
    mean_car, low, high = _bootstrap(np.cumsum(ar, axis=1), groups, sizes, draws, rng)
    first_post = offsets.index(1)
    post_car, post_low, post_high = _bootstrap(np.cumsum(ar[:, first_post:], axis=1), groups, sizes, draws, rng)
    return EventStudy(offsets, mean_car, low, high, post_offsets, post_car, post_low, post_high, len(ar), len(sizes))
