from random import Random

import pytest
import numpy as np

from src.analytics.backtest import strategy_returns


def test_independent_daily_ledger():
    rng = Random(20261222)
    for n in (2, 3, 5, 20, 250, 500):
        prices = [rng.uniform(1, 500) for _ in range(n)]
        positions = [rng.choice((0, 0.5, 1)) for _ in range(n)]
        for cost in (0, 0.002, 0.01):
            last = 0
            expected = []
            for i in range(n - 1):
                held = positions[i]
                expected.append(held * (prices[i+1] / prices[i] - 1) - abs(held - last) * cost)
                last = held
            actual = strategy_returns(np.array(prices), np.array(positions), cost)
            assert actual.tolist() == pytest.approx(expected)
            assert strategy_returns(np.array(prices), np.array(positions), cost).tolist() == actual.tolist()
