"""Verified corporate-action normalization for the raw FinMind price dataset.

Keep downloaded OHLCV unchanged. Analysis uses split-adjusted prices and
reciprocal volumes; cash dividends are not reinvested.
"""
from __future__ import annotations

import pandas as pd

SPLIT_SOURCE = "https://api.yuantafunds.com/ECImage/ECBackstage/file/2025-06-17/ca6610a73d444bc09bc2035df79bfd25.pdf"
SPLIT_DATE = pd.Timestamp("2025-06-18")
REDUCTION_DATE = pd.Timestamp("2026-12-14")
REDUCTION_SOURCE = "https://www.nstock.tw/news/article_m?id=577341"
REDUCTION_RATIO = 0.7276355244
KNOWN_SUSPENSIONS = (("2431", "2026-12-03", "2026-12-11", REDUCTION_SOURCE),)
# Cash dividends so large that, with an ordinary limit move on the same day, the
# raw close-to-close drop passes MAX_UNEXPLAINED_MOVE. Prices stay unadjusted
# (dividends are not reinvested); only the jump check is told why the day moved.
# (symbol, ex-date, close before, reference price after, source)
KNOWN_EX_DIVIDENDS = (
    ("3040", "2026-12-17", 22.9, 19.4,
     "https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockDividendResult&data_id=3040&start_date=2026-12-17&end_date=2026-12-17"),
)
# Taiwan's ordinary daily limit is 10%; prices tick, so allow a little rounding.
DAILY_LIMIT = 0.105
PRICE_BASIS = {
    "kind": "known_split_adjusted",
    "cash_dividends_reinvested": False,
    "splits": [
        {"symbol": "0050", "effective_date": "2025-06-18", "new_units_per_old": 4, "source": SPLIT_SOURCE},
        {"symbol": "2431", "effective_date": "2026-12-14", "new_units_per_old": REDUCTION_RATIO, "source": REDUCTION_SOURCE},
    ],
}


def adjust_finmind_splits(frame: pd.DataFrame) -> pd.DataFrame:
    """Apply verified share exchanges once, only when both sides are present."""
    adjusted = frame.copy(deep=True)
    dates = pd.to_datetime(adjusted["date"])
    actions = (
        ("0050", SPLIT_DATE, 4., 2.5, 6.),
        ("2431", REDUCTION_DATE, REDUCTION_RATIO, .62, .84),
    )
    for symbol, effective, ratio, lower, upper in actions:
        adjusted = _adjust_exchange(adjusted, dates, symbol, effective, ratio, lower, upper)
    return adjusted


def _adjust_exchange(
    adjusted: pd.DataFrame, dates: pd.Series, code: str, effective: pd.Timestamp,
    ratio: float, lower: float, upper: float,
) -> pd.DataFrame:
    symbol = adjusted["symbol"].astype(str).eq(code)
    before = symbol & dates.lt(effective)
    after = symbol & dates.ge(effective)
    if not before.any() or not after.any():
        return adjusted
    previous = adjusted.loc[before].assign(_date=dates[before]).sort_values("_date").iloc[-1]
    following = adjusted.loc[after].assign(_date=dates[after]).sort_values("_date").iloc[0]
    boundary_ratio = float(previous["close"]) / float(following["close"])
    if not lower < boundary_ratio < upper:
        raise ValueError(f"{code} share-exchange boundary is inconsistent with raw FinMind prices; refusing to double-adjust or guess.")
    for column in ("open", "high", "low", "close"):
        adjusted[column] = adjusted[column].astype(float)
        adjusted.loc[before, column] = adjusted.loc[before, column] / ratio
    adjusted["volume"] = adjusted["volume"].astype(float)
    adjusted.loc[before, "volume"] = adjusted.loc[before, "volume"] * ratio
    return adjusted


# Taiwan's daily price limit is 10%; ex-dividend days can exceed it, but splits
# and capital reductions move far more. Anything beyond this is unexplained;
# the largest ex-dividend move among the tracked symbols since 2021 is about 15%.
MAX_UNEXPLAINED_MOVE = 0.20


def reject_unexplained_jumps(frame: pd.DataFrame, limit: float = MAX_UNEXPLAINED_MOVE) -> pd.DataFrame:
    """Fail instead of publishing a split or capital reduction as a market crash."""
    ordered = frame.assign(_date=pd.to_datetime(frame["date"])).sort_values(["symbol", "_date"], kind="stable")
    moves = ordered.groupby("symbol")["close"].pct_change().abs()
    previous = ordered.groupby("symbol")["close"].shift()
    flagged = ordered.loc[moves > limit].assign(prev_close=previous[moves > limit], day=ordered["_date"][moves > limit])
    jumps = flagged.loc[[not _explained_ex_dividend(row) for row in flagged.itertuples(index=False)], ["symbol", "date"]]
    if not jumps.empty:
        listed = ", ".join(f"{row.symbol} {pd.Timestamp(row.date).date()}" for row in jumps.head(5).itertuples(index=False))
        raise ValueError(f"Unexplained single-day price move above {limit:.0%} (likely an unhandled corporate action): {listed}")
    return frame


def _explained_ex_dividend(row) -> bool:
    """A listed ex-dividend day whose prior close matches and whose move from the new reference is a normal limit move."""
    day = str(pd.Timestamp(row.day).date())
    for symbol, date, before, after, _source in KNOWN_EX_DIVIDENDS:
        if str(row.symbol) == symbol and day == date:
            return abs(float(row.prev_close) - before) < 1e-6 and abs(float(row.close) / after - 1) <= DAILY_LIMIT
    return False
