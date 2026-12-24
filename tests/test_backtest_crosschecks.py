"""Seeded random checks of corporate actions, suspensions and thresholds against the backtest."""
from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from src.analytics.backtest import crossover_positions, strategy_returns
from src.analytics.events import abnormal_returns, anomaly_days, robust_z, study
from src.corporate_actions import SPLIT_DATE, adjust_finmind_splits
from src.export_web import common_trading_days

SEEDS = range(20)


def walk(seed: int, n: int = 300) -> np.ndarray:
    return 100 * np.exp(np.cumsum(np.random.default_rng(seed).normal(0.0003, 0.015, n)))


@pytest.mark.parametrize("seed", SEEDS)
def test_price_unit_never_changes_the_result(seed):
    prices = walk(seed)
    positions = crossover_positions(prices, 10, 30)
    for factor in (0.25, 4.0):
        scaled = prices * factor
        assert np.array_equal(crossover_positions(scaled, 10, 30), positions)
        np.testing.assert_allclose(strategy_returns(scaled, positions), strategy_returns(prices, positions), atol=1e-12)


@pytest.mark.parametrize("seed", SEEDS)
def test_split_adjustment_recovers_the_backtest_of_a_history_without_a_split(seed):
    true = walk(seed)
    days = pd.bdate_range(SPLIT_DATE - pd.offsets.BDay(150), periods=len(true))
    raw = np.where(days < SPLIT_DATE, true * 4, true)
    frame = pd.DataFrame({"date": days.strftime("%Y-%m-%d"), "symbol": "0050", "volume": 1000})
    for column in ("open", "high", "low", "close"):
        frame[column] = raw
    adjusted = adjust_finmind_splits(frame)["close"].to_numpy()

    def run(prices):
        return strategy_returns(prices, crossover_positions(prices, 10, 30))

    np.testing.assert_allclose(run(adjusted), run(true), atol=1e-12)
    # The raw series must really be wrong, or this test proves nothing.
    held = np.ones(len(true))
    assert strategy_returns(raw, held, 0).min() < -0.7


def test_cash_dividend_is_a_price_loss_because_it_is_not_reinvested():
    prices = np.array([100.0, 100.0, 95.0, 95.0])
    assert strategy_returns(prices, np.ones(4), 0).tolist() == pytest.approx([0, -0.05, 0])


@pytest.mark.parametrize("seed", SEEDS)
def test_a_suspension_moves_the_gap_into_one_return_and_loses_nothing(seed):
    rng = np.random.default_rng(seed)
    prices = pd.DataFrame({"A": walk(seed), "B": walk(seed + 1000)}, index=[f"{i:04d}" for i in range(300)])
    start = int(rng.integers(50, 250))
    halted = prices.copy()
    halted.iloc[start : start + 7, 0] = np.nan
    common = common_trading_days(halted)
    assert len(common) == 293
    for symbol in prices:
        kept = common[symbol].to_numpy()
        growth = np.prod(1 + strategy_returns(kept, np.ones(len(kept)), 0))
        assert growth == pytest.approx(prices[symbol].iloc[-1] / prices[symbol].iloc[0])


@pytest.mark.parametrize("cost", [0, 0.001, 0.004425, 0.01])
def test_higher_cost_lowers_the_total_by_exactly_the_turnover(cost):
    for seed in SEEDS:
        prices = walk(seed)
        positions = crossover_positions(prices, 10, 30)
        turnover = np.abs(np.diff(np.concatenate([[0.0], positions[:-1]]))).sum()
        free, paid = strategy_returns(prices, positions, 0), strategy_returns(prices, positions, cost)
        assert free.sum() - paid.sum() == pytest.approx(turnover * cost)


def test_a_stricter_anomaly_threshold_only_removes_days():
    for seed in SEEDS:
        returns = pd.Series(np.random.default_rng(seed).standard_t(3, 800) * 0.01)
        masks = [anomaly_days(returns, threshold) for threshold in (3, 4, 5, 6)]
        assert masks[0].sum() > masks[-1].sum()
        for looser, stricter in zip(masks, masks[1:]):
            assert not (stricter & ~looser).any()


def test_the_injected_rebound_is_found_at_every_reasonable_threshold():
    """The conclusion must not hinge on the published cut-off of 5."""
    paths: dict[int, list[np.ndarray]] = {4: [], 5: [], 6: []}
    for seed in range(12):
        returns = np.random.default_rng(seed).normal(0, 0.01, 900)
        for day in (300, 500, 700):
            returns[day] = -0.12
            returns[day + 1 : day + 4] += 0.01
        scores = robust_z(pd.Series(returns))
        for threshold, found in paths.items():
            for day in np.flatnonzero(scores < -threshold):
                path = abnormal_returns(returns, int(day))
                if path is not None:
                    found.append(path)
    for found in paths.values():
        result = study(found)
        third = result.post_offsets.index(3)
        assert result.n_events >= 36
        assert result.post_low[third] > 0
        assert result.post_low[third] <= 0.03 <= result.post_high[third]
