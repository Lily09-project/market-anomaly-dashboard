from datetime import date

import pytest

from scripts.forecast_research.refresh import CLOSE, CODE, parse_close


def _payload(day: str, rows: list[list[str]]) -> dict:
    return {"date": day, "stat": "OK", "tables": [{"fields": [CODE, CLOSE], "data": rows}]}


def test_parse_keeps_only_priced_tracked_symbols():
    prices = parse_close(
        _payload("20261211", [["2330", "1,500.00"], ["2431", "--"], ["001", "1.00"]]),
        date(2026, 12, 11),
        {"2330", "2431"},
    )
    assert prices.to_dict(orient="records") == [{"date": "2026-12-11", "symbol": "2330", "close": 1500.0}]


@pytest.mark.parametrize("day,rows", [
    ("20261210", [["2330", "1500"]]),
    ("20261211", [["2330", "1500"], ["2330", "1501"]]),
    ("20261211", [["2330", "0"]]),
    ("20261211", [["2330", "inf"]]),
])
def test_parse_rejects_stale_duplicate_and_invalid_close(day, rows):
    with pytest.raises(ValueError):
        parse_close(_payload(day, rows), date(2026, 12, 11), {"2330"})
