from __future__ import annotations

import argparse
import hashlib
import json
import math
from datetime import date
from pathlib import Path

import pandas as pd
import requests

CLOSE_URL = "https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX"
CODE = "證券代號"
CLOSE = "收盤價"


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def parse_close(payload: dict, day: date, symbols: set[str]) -> pd.DataFrame:
    if payload.get("date") != day.strftime("%Y%m%d") or payload.get("stat") != "OK":
        raise ValueError(f"TWSE has not published the requested date: {day}")
    candidates = [table for table in payload.get("tables", []) if {CODE, CLOSE} <= set(table.get("fields", []))]
    if len(candidates) != 1:
        raise ValueError(f"Expected one TWSE closing-price table for {day}")
    table = candidates[0]
    i, j = (table["fields"].index(field) for field in (CODE, CLOSE))
    rows = []
    seen = set()
    for entry in table["data"]:
        symbol = entry[i].strip()
        if symbol not in symbols:
            continue
        if symbol in seen:
            raise ValueError(f"Duplicate TWSE quote: {day} {symbol}")
        seen.add(symbol)
        value = str(entry[j]).replace(",", "").strip()
        if value in {"--", "---", ""}:
            continue
        close = float(value)
        if not math.isfinite(close) or close <= 0:
            raise ValueError(f"Invalid TWSE close: {day} {symbol}")
        rows.append((day.isoformat(), symbol, close))
    if not rows:
        raise ValueError(f"No valid TWSE closes for tracked symbols on {day}")
    return pd.DataFrame(rows, columns=["date", "symbol", "close"])


def load_prices(path: Path) -> pd.DataFrame:
    data = pd.read_csv(path, usecols=["date", "symbol", "close"], dtype={"symbol": str})
    dates = pd.to_datetime(data["date"], format="%Y-%m-%d", errors="raise")
    if data.empty or dates.isna().any() or data["symbol"].isna().any() or data.duplicated(["date", "symbol"]).any():
        raise ValueError(f"Missing or duplicate data in {path}")
    if not data["close"].map(lambda price: math.isfinite(price) and price > 0).all():
        raise ValueError(f"Invalid prices in {path}")
    return data


def refresh(tw_path: Path, us_path: Path, tw_end: date, us_end: date, out: Path, suspended: set[str]) -> None:
    taiwan, usa = load_prices(tw_path), load_prices(us_path)
    if usa["date"].max() != us_end.isoformat():
        raise ValueError("US input does not end on the requested completed trading date")
    if set(usa.loc[usa.date.eq(us_end.isoformat()), "symbol"]) != set(usa.symbol):
        raise ValueError("US input has incomplete coverage on the requested closing date")
    last = date.fromisoformat(taiwan["date"].max())
    if not last < tw_end:
        raise ValueError("TW input must end before the requested refresh date")
    selected = set(taiwan.symbol)
    dates = pd.bdate_range(last, tw_end).date.tolist()
    daily = []
    coverage = {}
    with requests.Session() as http:
        for day in dates:
            response = http.get(
                CLOSE_URL, params={"date": day.strftime("%Y%m%d"), "type": "ALLBUT0999", "response": "json"},
                timeout=15, allow_redirects=False,
            )
            if response.is_redirect:
                raise ValueError("TWSE redirect")
            response.raise_for_status()
            prices = parse_close(response.json(), day, selected)
            coverage[day.isoformat()] = int(len(prices))
            daily.append(prices)
    overlap = taiwan.loc[taiwan.date.eq(last.isoformat())].merge(daily[0], on=["date","symbol"], suffixes=("_old","_twse"))
    if set(overlap.symbol) != set(taiwan.loc[taiwan.date.eq(last.isoformat()),"symbol"]):
        raise ValueError("TWSE did not cover all observed closes on the overlap date")
    if ((overlap.close_old - overlap.close_twse).abs() > .005).any():
        raise ValueError("TWSE and cached FinMind closes disagree on overlap date")
    missing_on_close = selected - set(daily[-1].symbol)
    if missing_on_close != suspended:
        raise ValueError(f"Unconfirmed latest-day coverage difference: {sorted(missing_on_close ^ suspended)}")
    merged = pd.concat([taiwan, *daily[1:]], ignore_index=True).sort_values(["symbol","date"])
    jumps = merged["close"].groupby(merged["symbol"]).pct_change()
    if (jumps.abs().gt(.20) & merged.date.gt(last.isoformat())).any():
        raise ValueError("Unexplained price change above 20% in newly joined rows")
    out.mkdir(parents=True, exist_ok=True)
    tw_out, us_out = out/"expanded_cleaned.csv", out/"us.csv"
    merged.to_csv(tw_out, index=False)
    usa.sort_values(["symbol","date"]).to_csv(us_out, index=False)
    payload = {
        "tw_fallback_url": CLOSE_URL,
        "tw_historical_source": "FinMind TaiwanStockPrice, existing split adjustment",
        "us_source": "FinMind USStockPrice adjusted close",
        "source_cutoffs": {"TW":tw_end.isoformat(),"US":us_end.isoformat()},
        "input_sha256": {"TW":digest(tw_path),"US":digest(us_path)},
        "output_sha256": {"TW":digest(tw_out),"US":digest(us_out)},
        "output_rows": {"TW":len(merged),"US":len(usa)},
        "coverage_by_twse_date":coverage,
        "overlap_verified_symbols": len(overlap),
        "tw_suspended_on_cutoff": sorted(suspended),
    }
    (out/"refresh.json").write_text(json.dumps(payload,indent=2),encoding="utf-8")
    print(json.dumps(payload,indent=2))


def main() -> None:
    parser = argparse.ArgumentParser(description="Refresh a known TWSE session range and verify the US closing cutoff.")
    parser.add_argument("--tw-input", type=Path, required=True)
    parser.add_argument("--us-input", type=Path, required=True)
    parser.add_argument("--tw-end", type=date.fromisoformat, required=True)
    parser.add_argument("--us-end", type=date.fromisoformat, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--tw-suspended", action="append", default=[], help="Symbol with a verified suspension on the cutoff date.")
    args = parser.parse_args()
    refresh(args.tw_input,args.us_input,args.tw_end,args.us_end, args.out, set(args.tw_suspended))


if __name__ == "__main__":
    main()
