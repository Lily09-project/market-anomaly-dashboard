"""Verify the production forecast snapshot before GitHub Pages replaces the live site."""
from __future__ import annotations

import argparse
import json
from datetime import date, datetime, time
from pathlib import Path
from zoneinfo import ZoneInfo

import requests

MARKETS = {"tw": ("Asia/Taipei", time(13, 30), 14), "us": ("America/New_York", time(16), 7)}
LIVE = "https://lily09-project.github.io/market-anomaly-dashboard/data/forecast.json"


def previous_cutoff(previous: dict, market: str) -> str | None:
    return (previous.get("volatility", {}).get(market) or {}).get("as_of") or max(
        (row["as_of"] for row in previous.get(market, [])), default=None
    )


def verify(payload: dict, previous: dict, now: datetime) -> None:
    if payload["is_simulated"]:
        raise ValueError("Production must use real closing prices.")
    for market, (timezone, close, limit) in MARKETS.items():
        local = now.astimezone(ZoneInfo(timezone))
        data = payload["volatility"][market]
        if data["status"] not in {"har_ridge", "ewma"} or not data["rows"]:
            raise ValueError(f"{market}: no usable daily forecasts.")
        latest = date.fromisoformat(data["as_of"])
        old = previous_cutoff(previous, market)
        age = (local.date() - latest).days
        if age < 0 or (age == 0 and local.time() < close):
            raise ValueError(f"{market}: cutoff {latest} is after the latest completed session.")
        if age > limit or (old and latest < date.fromisoformat(old)):
            raise ValueError(f"{market}: stale or regressed cutoff {latest}; last deployment was {old}.")
        if market == "us" and len(data["rows"]) != payload["us_requested"]:
            raise ValueError("US coverage is incomplete on the latest session.")
        print(f"{market}: {latest}, {len(data['rows'])} forecasts, {data['status']}")


def verify_taiwan_alignment(payload: dict, quotes: dict, provenance: dict) -> None:
    cutoff = payload["volatility"]["tw"]["as_of"]
    if quotes["status"] == "ok" and quotes["trade_date"] > cutoff:
        raise ValueError("Taiwan forecasts lag the dated exchange closing snapshot.")
    if provenance["range"]["end"] != cutoff:
        raise ValueError("Taiwan common-calendar analysis and forecasts must share the latest close.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("web/dist/data/forecast.json"))
    parser.add_argument("--compare-live", action="store_true")
    args = parser.parse_args()
    previous = {}
    if args.compare_live:
        with requests.get(LIVE, timeout=15, allow_redirects=False) as response:
            if response.is_redirect:
                raise ValueError("Unexpected redirect fetching the published cutoff.")
            if response.status_code != 404:
                response.raise_for_status()
                previous = response.json()
    payload = json.loads(args.data.read_text(encoding="utf-8"))
    verify(payload, previous, datetime.now().astimezone())
    quotes = json.loads(args.data.with_name("twse_market.json").read_text(encoding="utf-8"))
    provenance = json.loads(args.data.with_name("provenance.json").read_text(encoding="utf-8"))
    verify_taiwan_alignment(payload, quotes, provenance)


if __name__ == "__main__":
    main()
