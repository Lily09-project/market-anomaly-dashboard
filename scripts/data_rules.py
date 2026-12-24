"""Rules the published market snapshot must satisfy."""


def check(data: dict) -> list[str]:
    problems = []
    overview = data["overview.json"]
    dates = overview["dates"]
    if dates != sorted(set(dates)):
        problems.append("trading dates are not unique and ascending")
    codes = [row["symbol"] for row in overview["symbols"]]
    if len(codes) != len(set(codes)):
        problems.append("overview.json repeats a symbol")
    for name in ("backtest.json", "events.json", "regimes.json"):
        if set(data[name]["symbols"]) != set(codes):
            problems.append(f"{name} and overview.json list different symbols")
    for row in overview["symbols"]:
        close = row["close"]
        if len(close) != len(dates):
            problems.append(f"{row['symbol']}: {len(close)} closes for {len(dates)} dates")
        if any(price is None or price <= 0 for price in close):
            problems.append(f"{row['symbol']}: missing or non-positive close")
    return problems
