import pytest
import numpy as np
from src.analytics.backtest import strategy_returns, assert_causal, LookaheadError


def test_costs_use_yesterdays_holding_and_reject_future_signals():
    prices = np.array([100., 110., 99., 198.])
    positions = np.array([1., 1., 0., 1.])
    np.testing.assert_allclose(strategy_returns(prices, positions, 0.002), [0.098, -0.1, -0.002])
    with pytest.raises(LookaheadError):
        assert_causal(lambda values: np.full(len(values), values[-1]), np.arange(1., 301.))
