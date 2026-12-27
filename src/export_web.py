"""Run every analysis and write the JSON the static site reads.

Deterministic by construction: no wall-clock time, sorted keys, fixed
seeds and rounded floats, so two runs produce byte-identical files and the
manifest hashes can be checked in the browser.
"""
from __future__ import annotations

from src.corporate_actions import KNOWN_SUSPENSIONS, PRICE_BASIS

import argparse
import hashlib
import tempfile
import io
import json
import math
import os
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from src.analytics import backtest, events, hmm, risk, stats, volatility_forecast
from src.fetch_twse import MARKET_COLUMNS
from src.generate_sample_data import CONTROL_SYMBOL, JUMPS_PER_STOCK, REBOUND_DAYS, REBOUND_PER_DAY, REGIMES
from src.utils import load_config, project_path

SCHEMA_VERSION = "2.1"
DEFAULT_OUT = Path("web/public/data")
N_STATES = 3
STATE_LABELS = ("平穩", "震盪", "高波動")
EVENT_Z = 5.0
IS_SHARE = 0.6
MIN_HISTORY_DAYS = backtest.WALK_FORWARD_TRAIN + backtest.WALK_FORWARD_TEST + 1
STRESS_DEFAULTS = {"horizon": 60, "block": 10, "paths": 2000, "seed": 20261024}
NAMES = {
    "0050": "元大台灣50",
    "2330": "台積電",
    "2317": "鴻海",
    "2454": "聯發科",
    "2308": "台達電",
    "2382": "廣達",
    "2881": "富邦金",
    "2882": "國泰金",
    "2412": "中華電",
    "1301": "台塑",
    CONTROL_SYMBOL: "隨機漫步對照組",
}


class InsufficientHistoryError(ValueError):
    """Raised when a series is too short to fit, backtest and test honestly."""


def _num(value: float | None, digits: int = 6) -> float | None:
    if value is None or (isinstance(value, float) and not math.isfinite(value)):
        return None
    return round(float(value), digits)


def _nums(values, digits: int = 6) -> list[float | None]:
    return [_num(float(v), digits) for v in values]


def _write_json(path: Path, payload: Any) -> str:
    text = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    content = (text + "\n").encode("utf-8")
    # A byte comparison also detects corruption of the same length.
    if path.is_file() and not path.is_symlink():
        info = path.stat()
        public = os.name != "posix" or (info.st_mode & 0o7777) == 0o644
        if public and info.st_size == len(content) and path.read_bytes() == content:
            return hashlib.sha256(content).hexdigest()
    # Commit one complete file at a time. A failed write preserves the last readable version.
    handle = tempfile.NamedTemporaryFile(dir=path.parent, prefix=".export-", delete=False)
    temporary = Path(handle.name)
    try:
        with handle:
            handle.write(content)
        # Only finalized public web assets must be readable by the static server.
        if os.name == "posix":
            temporary.chmod(0o644)
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)
    return hashlib.sha256(content).hexdigest()


def _segments(states: np.ndarray) -> list[list[int]]:
    """Run-length encode a state path as [start, end, state] (inclusive)."""
    out: list[list[int]] = []
    start = 0
    for i in range(1, len(states) + 1):
        if i == len(states) or states[i] != states[start]:
            out.append([start, i - 1, int(states[start])])
            start = i
    return out


def _bic(log_likelihood: float, k: int, n: int) -> float:
    params = 2 * k + k * (k - 1) + (k - 1)
    return -2 * log_likelihood + params * math.log(n)


def _single_state_loglik(x: np.ndarray) -> float:
    var = max(float(x.var()), 1e-12)
    return float(np.sum(-0.5 * np.log(2 * math.pi * var) - 0.5 * (x - x.mean()) ** 2 / var))


def current_regime(probabilities: np.ndarray) -> dict[str, Any]:
    """Most probable state on the latest day, its probability and how long it has led.

    The Viterbi path is the single most likely *sequence*; its last state can
    carry a small marginal probability when two short-lived states share the
    mass. "Current state" therefore uses the latest posterior instead.
    """
    leading = np.argmax(probabilities, axis=1)
    state = int(leading[-1])
    days = 0
    for value in leading[::-1]:
        if value != state:
            break
        days += 1
    return {"state": state, "probability": _num(float(probabilities[-1, state]), 3), "days": days}


def analyse_regimes(returns: np.ndarray, truth: np.ndarray | None) -> tuple[dict[str, Any], hmm.HMMResult, np.ndarray]:
    """Fit 1–3 state HMMs, keep the 3-state model for display and report BIC and accuracy."""
    prefilter = events.anomaly_days(pd.Series(returns)).to_numpy()
    x = returns.copy()
    x[prefilter] = np.nan  # jumps are studied separately; they would otherwise become a "state"
    observed = x[~np.isnan(x)]
    fits = {k: hmm.fit(x, k, seed=k) for k in (2, 3)}
    bic = {1: _bic(_single_state_loglik(observed), 1, len(observed))} | {k: _bic(f.log_likelihood, k, len(observed)) for k, f in fits.items()}
    chosen = min(bic, key=bic.get)
    model = fits[N_STATES]
    path = hmm.viterbi(x, model)
    probabilities = hmm.posterior(x, model)
    payload: dict[str, Any] = {
        "labels": list(STATE_LABELS),
        "means_annual": _nums(model.means * stats.TRADING_DAYS, 4),
        "vol_annual": _nums(np.sqrt(model.variances * stats.TRADING_DAYS), 4),
        "transition": [_nums(row, 4) for row in model.transition],
        "expected_days": _nums(model.expected_durations, 1),
        "share": _nums(np.bincount(path, minlength=N_STATES) / len(path), 4),
        "log_likelihood": [_num(v, 2) for v in model.history],
        "segments": _segments(path),
        "current": current_regime(probabilities),
        "bic": {str(k): _num(v, 1) for k, v in bic.items()},
        "bic_choice": int(chosen),
        "excluded_jump_days": int(prefilter.sum()),
        "accuracy": None,
        "confusion": None,
        "truth_segments": None,
    }
    if truth is not None:
        accuracy, perm = hmm.aligned_accuracy(path, truth, N_STATES)
        mapped = np.array(perm)[path]
        confusion = np.zeros((N_STATES, N_STATES), dtype=int)
        for t, p in zip(truth, mapped):
            confusion[t, p] += 1
        payload.update(accuracy=_num(accuracy, 4), confusion=confusion.tolist(), truth_segments=_segments(truth))
    return payload, model, x



EVENT_WARMUP = 252
EVENT_REFIT = 63
EVENT_LOOKBACK = 504


def causal_event_scores(returns: np.ndarray, warmup: int = EVENT_WARMUP) -> tuple[np.ndarray, np.ndarray]:
    """Quarterly refits use only prior returns; each scored block is held out."""
    values = np.asarray(returns, dtype=float)
    z = np.full(len(values), np.nan)
    states = np.zeros(len(values), dtype=int)
    for origin in range(warmup, len(values), EVENT_REFIT):
        history_start = max(0, origin-EVENT_LOOKBACK)
        end = min(origin+EVENT_REFIT, len(values))
        training = values[history_start:origin].copy()
        training[events.anomaly_days(pd.Series(training)).to_numpy()] = np.nan
        model = hmm.fit(training, N_STATES, n_init=2, max_iter=100, seed=31)
        block = values[history_start:end]
        block_z = hmm.predictive_z(block, model)
        offset = origin-history_start
        z[origin:end] = block_z[offset:]
        filtered = model.initial.copy()
        for index, value in enumerate(block):
            predicted = filtered if index == 0 else filtered @ model.transition
            if index >= offset:
                states[history_start+index] = int(np.argmax(predicted))
            likelihood = np.ones(N_STATES) if np.isnan(value) else np.maximum(
                np.exp(-0.5 * (value-model.means)**2/model.variances) / np.sqrt(2*np.pi*model.variances), 1e-300,
            )
            filtered = predicted * likelihood
            filtered /= filtered.sum()
    return z, states


def analyse_events(dates: list[str], returns: np.ndarray, truth_dates: set[str] | None) -> tuple[dict[str, Any], list[tuple[str, np.ndarray]], list[tuple[str, np.ndarray]]]:
    z, state_at = causal_event_scores(returns)
    found, negatives, positives = [], [], []
    for i in np.flatnonzero(np.abs(np.nan_to_num(z)) > EVENT_Z):
        date = dates[i + 1]
        abnormal = events.abnormal_returns(returns, int(i))
        if abnormal is not None:
            (negatives if returns[i] < 0 else positives).append((date, abnormal))
        found.append(
            {
                "date": date,
                "return": _num(returns[i], 5),
                "z": _num(z[i], 2),
                "state": int(state_at[i]),
                "injected": (date in truth_dates) if truth_dates is not None else None,
                "car_post": _nums(np.cumsum(abnormal[1 - events.WINDOW[0] :]), 5) if abnormal is not None else None,
            }
        )
    return {"events": found}, negatives, positives


def _study_payload(observations: list[tuple[str, np.ndarray]]) -> dict[str, Any]:
    dates = [date for date, _ in observations]
    abnormal = [path for _, path in observations]
    s = events.study(abnormal, dates=dates)
    legacy = events.study(abnormal)
    third = legacy.post_offsets.index(3)
    return {
        "n": s.n_events,
        "event_days": s.n_event_days,
        "event_bootstrap_day3": _nums([legacy.post_low[third], legacy.post_high[third]], 5),
        "offsets": s.offsets,
        "car": _nums(s.mean_car, 5),
        "low": _nums(s.low, 5),
        "high": _nums(s.high, 5),
        "post_offsets": s.post_offsets,
        "post_car": _nums(s.post_car, 5),
        "post_low": _nums(s.post_low, 5),
        "post_high": _nums(s.post_high, 5),
    }


def _equity(returns: np.ndarray, indices: list[int]) -> list[float | None]:
    curve = np.cumprod(1 + returns)
    return _nums(curve[indices], 4)


def analyse_backtest(dates: list[str], prices: np.ndarray) -> dict[str, Any]:
    if len(prices) < MIN_HISTORY_DAYS:
        raise InsufficientHistoryError(
            f"Need at least {MIN_HISTORY_DAYS} prices for a complete walk-forward test fold; got {len(prices)}."
        )
    grid = backtest.parameter_grid()
    matrix = backtest.returns_matrix(prices, grid)
    split = int(len(matrix) * IS_SHARE)
    in_sample = [stats.sharpe(matrix[:split, j]) for j in range(len(grid))]
    out_sample = [stats.sharpe(matrix[split:, j]) for j in range(len(grid))]
    full = [stats.sharpe(matrix[:, j]) for j in range(len(grid))]
    best_is = int(np.argmax(in_sample))
    best_full = int(np.argmax(full))
    fast, slow = grid[best_full]
    backtest.assert_causal(lambda p: backtest.crossover_positions(p, fast, slow), prices)
    positions = backtest.positions_matrix(prices, grid)
    folds, oos = backtest.walk_forward(matrix, positions=positions)
    pbo, logits = backtest.cscv_pbo(matrix)
    dsr = backtest.deflated_sharpe(matrix[:, best_full], full)
    asset = np.diff(prices) / prices[:-1]
    first_oos = folds[0].test[0] if folds else len(asset)
    step = 5
    indices = list(range(0, len(oos), step))
    if indices and indices[-1] != len(oos) - 1:
        indices.append(len(oos) - 1)
    return {
        "fast": list(backtest.FAST),
        "slow": list(backtest.SLOW),
        "grid": [list(g) for g in grid],
        "cost_per_trade": backtest.COST_PER_TRADE,
        "split_date": dates[split + 1],
        "is_sharpe": _nums(in_sample, 3),
        "oos_sharpe": _nums(out_sample, 3),
        "full_sharpe": _nums(full, 3),
        "best_is": best_is,
        "best_full": best_full,
        "best_is_oos_rank": int(np.sum(np.array(out_sample) > out_sample[best_is])) + 1,
        "walk_forward": [
            {
                "train_start": dates[f.train[0] + 1],
                "test_start": dates[f.test[0] + 1],
                "test_end": dates[f.test[1]],
                "params": list(grid[f.chosen]),
                "train_sharpe": _num(f.train_sharpe, 3),
                "test_sharpe": _num(f.test_sharpe, 3),
            }
            for f in folds
        ],
        "oos_sharpe_stitched": _num(stats.sharpe(oos), 3),
        "buy_hold_sharpe_oos": _num(stats.sharpe(asset[first_oos : first_oos + len(oos)]), 3),
        "equity": {
            "start": dates[first_oos + 1],
            "step": step,
            "dates": [dates[first_oos + i + 1] for i in indices],
            "walk_forward": _equity(oos, indices),
            "buy_hold": _equity(asset[first_oos : first_oos + len(oos)], indices),
        },
        "pbo": _num(pbo, 3),
        "pbo_tied_share": _num(1 - len(logits) / math.comb(backtest.CSCV_BLOCKS, backtest.CSCV_BLOCKS // 2), 3),
        "logits": _nums(logits, 3),
        "dsr": {k: _num(v, 4) for k, v in dsr.items()},
        "max_drawdown_best": _num(stats.max_drawdown(matrix[:, best_full]), 4),
        "causal_check": "passed",
    }


# Rounded so BLAS/SIMD last-bit differences between platforms cannot change the export.
PARITY_DIGITS = 12


def stress_parity(symbol: str, returns: np.ndarray) -> list[dict[str, Any]]:
    """Reference results the browser engine must reproduce."""
    cases = []
    for horizon, block, paths, seed in ((20, 5, 200, 7), (60, 10, 300, 11)):
        summary = risk.summarise(risk.block_bootstrap(returns, horizon, block, paths, seed))
        cases.append(
            {
                "symbol": symbol,
                "horizon": horizon,
                "block": block,
                "paths": paths,
                "seed": seed,
                "var95": _num(summary["var95"], PARITY_DIGITS),
                "cvar95": _num(summary["cvar95"], PARITY_DIGITS),
                "var99": _num(summary["var99"], PARITY_DIGITS),
                "cvar99": _num(summary["cvar99"], PARITY_DIGITS),
                "median_last": _num(summary["fan"]["0.5"][-1], PARITY_DIGITS),
            }
        )
    return cases


def _finmind_source_quality(config: dict[str, Any], provider: str, simulated: bool) -> dict[str, int] | None:
    """Bind public provenance to the validated raw FinMind snapshot and its exclusions."""
    if simulated or provider != "finmind":
        return None
    metadata_path = project_path(config["data"].get("source_metadata_path", "reports/metrics/source_metadata.json"))
    raw_path = project_path(Path(config["data"]["raw_dir"]) / "market_finmind.csv")
    try:
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        raw_digest = hashlib.sha256(raw_path.read_bytes()).hexdigest()
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError("FinMind source quality metadata is missing or unreadable.") from exc
    if not isinstance(metadata, dict) or metadata.get("provider") != "finmind" or metadata.get("status") != "success":
        raise ValueError("FinMind source quality metadata is invalid.")
    if metadata.get("is_simulated_data") is not False or metadata.get("data_source") != "API Data":
        raise ValueError("FinMind metadata does not identify a real public API source.")
    if metadata.get("data_file_sha256") != raw_digest:
        raise ValueError("FinMind source quality metadata does not match the raw data file.")
    counts = ("row_count", "source_row_count", "excluded_no_trade_rows")
    values: dict[str, int] = {}
    for key in counts:
        value = metadata.get(key)
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            raise ValueError("FinMind source quality metadata contains invalid row counts.")
        values[key] = value
    if values["row_count"] <= 0 or values["source_row_count"] != values["row_count"] + values["excluded_no_trade_rows"]:
        raise ValueError("FinMind source quality row counts are inconsistent.")
    return {
        "source_row_count": values["source_row_count"],
        "usable_price_rows": values["row_count"],
        "excluded_no_trade_rows": values["excluded_no_trade_rows"],
    }


TWSE_SOURCES = [
    {"label": "證交所 OpenAPI（盤後快照，免金鑰）", "url": "https://openapi.twse.com.tw/"},
    {"label": "政府資料開放授權條款－第 1 版", "url": "https://data.gov.tw/license"},
]


def _unique_sources(sources: list[dict[str, str]]) -> list[dict[str, str]]:
    """Keep the first entry per URL so a shared licence is listed once."""
    unique: dict[str, dict[str, str]] = {}
    for source in sources:
        unique.setdefault(source["url"], source)
    return list(unique.values())


# Exchange closes are quoted to two decimals; anything larger is a real mismatch.
CROSS_CHECK_TOLERANCE = 0.005


def _finmind_raw_close(config: dict[str, Any], trade_date: str) -> dict[str, float]:
    """Unadjusted FinMind closes on the TWSE date, so the split adjustment cannot hide a mismatch."""
    raw_path = project_path(Path(config["data"]["raw_dir"]) / "market_finmind.csv")
    if not raw_path.exists():
        return {}
    raw = pd.read_csv(raw_path, dtype={"symbol": "string"})
    rows = raw.loc[raw["date"] == trade_date]
    return {str(r.symbol): float(r.close) for r in rows.itertuples(index=False)}


def twse_payload(config: dict[str, Any], wide: pd.DataFrame, simulated: bool, twse_path: Path | None) -> dict[str, Any]:
    """Latest exchange snapshot per symbol, or an explicit unavailable/sample status."""
    symbols = [s for s in wide.columns if s != CONTROL_SYMBOL]
    if simulated:
        # Labelled fixture so previews and tests exercise the panel; never shown as real.
        last = wide.iloc[-1]
        trade_date = str(wide.index[-1])
        rows = {}
        for i, symbol in enumerate(symbols):
            close = round(float(last[symbol]), 2)
            is_etf = symbol.startswith("00")
            rows[symbol] = {
                "close": close, "change": round(close - float(wide[symbol].iloc[-2]), 2), "volume_shares": 1_000_000.0 * (i + 1), "value_twd": round(close * 1_000_000 * (i + 1)),
                "pe": None if is_etf else 15.0 + i, "dividend_yield_pct": None if is_etf else 2.0, "pb": None if is_etf else 2.5,
                "margin_balance": 20_000.0 * (i + 1), "margin_change": 100.0, "short_balance": 300.0, "short_change": -10.0,
                "cross_check": {"finmind_close": close, "match": True},
            }
        anchor = wide[symbols[0]].iloc[-20:]
        market = [{"date": str(d), "taiex": _num(float(v) * 100, 2), "change": None, "value_twd": 5e11} for d, v in anchor.items()]
        return {"status": "sample", "trade_date": trade_date, "symbols": rows, "market": market, "sources": []}
    if twse_path is None or not Path(twse_path).exists():
        return {"status": "unavailable", "trade_date": None, "symbols": {}, "market": [], "sources": TWSE_SOURCES}
    snapshot = json.loads(Path(twse_path).read_text(encoding="utf-8"))
    trade_date = snapshot["trade_date"]
    finmind = _finmind_raw_close(config, trade_date)
    rows = {}
    for symbol in symbols:
        daily = snapshot["daily"].get(symbol)
        margin = snapshot["margin"].get(symbol)
        if daily is None:
            continue
        valuation = snapshot["valuation"].get(symbol, {})
        reference = finmind.get(symbol)
        rows[symbol] = {
            "close": _num(daily["close"], 2),
            "change": _num(daily["change"], 2),
            "volume_shares": _num(daily["volume_shares"], 0),
            "value_twd": _num(daily["value_twd"], 0),
            "pe": _num(valuation.get("pe"), 2),
            "dividend_yield_pct": _num(valuation.get("dividend_yield_pct"), 2),
            "pb": _num(valuation.get("pb"), 2),
            "margin_balance": _num(margin["margin_balance"], 0) if margin else None,
            "margin_change": _num(margin["margin_balance"] - margin["margin_previous"], 0) if margin else None,
            "short_balance": _num(margin["short_balance"], 0) if margin else None,
            "short_change": _num(margin["short_balance"] - margin["short_previous"], 0) if margin else None,
            "cross_check": None if reference is None or daily["close"] is None else {
                "finmind_close": _num(reference, 2),
                "match": abs(reference - daily["close"]) <= CROSS_CHECK_TOLERANCE,
            },
        }
    market = [{k: _num(v, 2) if isinstance(v, float) else v for k, v in item.items()} for item in snapshot["market"]]
    return {"status": "ok", "trade_date": trade_date, "symbols": rows, "market": market, "sources": TWSE_SOURCES}


SAMPLE_MARKET_ROWS = 36


def market_wide_payload(trade_date: str | None, simulated: bool, twse_path: Path | None) -> dict[str, Any]:
    """Every listed security on the TWSE date; a seeded, labelled fixture in sample mode."""
    columns = list(MARKET_COLUMNS)
    if simulated:
        rng = np.random.default_rng(20261031)
        rows = []
        for i in range(SAMPLE_MARKET_ROWS):
            close = round(float(rng.uniform(10, 900)), 2)
            change = round(close * float(rng.normal(0, 0.02)), 2)
            etf = i % 6 == 0
            rows.append([
                f"{(9000 + i) if not etf else i:04d}", f"樣本{'ETF' if etf else '股'} {i + 1:02d}", close, change,
                round(change / (close - change), 6), float(round(rng.uniform(1e7, 5e10))),
                None if etf else round(float(rng.uniform(5, 60)), 2), None if etf else round(float(rng.uniform(0, 8)), 2),
                None if etf else round(float(rng.uniform(0.5, 8)), 2), float(int(rng.integers(0, 60000))), float(int(rng.integers(-800, 800))),
            ])
        rows.sort(key=lambda r: r[0])
        return {"status": "sample", "trade_date": trade_date, "columns": columns, "rows": rows, "sources": []}
    if twse_path is None or not Path(twse_path).exists():
        return {"status": "unavailable", "trade_date": None, "columns": columns, "rows": [], "sources": TWSE_SOURCES}
    snapshot = json.loads(Path(twse_path).read_text(encoding="utf-8"))
    return {"status": "ok", "trade_date": snapshot["trade_date"], "columns": columns, "rows": snapshot["all"], "sources": TWSE_SOURCES}


def documented_suspensions(prices: pd.DataFrame) -> list[dict[str, str]]:
    """Identify documented suspensions that are active at the latest price date."""
    if prices.empty:
        return []
    latest = prices.index[-1]
    return [
        {"symbol": symbol, "start": start, "end": end, "source": source}
        for symbol, start, end, source in KNOWN_SUSPENSIONS
        if start <= latest <= end and symbol in prices and pd.isna(prices.iloc[-1][symbol])
    ]


def common_trading_days(prices: pd.DataFrame) -> pd.DataFrame:
    """Keep the dates every symbol traded on, and say what that cost.

    One suspended symbol removes a date for all of them. That is the intended
    method (every comparison uses the same calendar), but if it drops the
    latest date the site would quietly publish a day-old snapshot, so the build
    log names the symbols that are missing it.
    """
    common = prices.dropna()
    dropped = len(prices) - len(common)
    if dropped:
        print(f"Common calendar: dropped {dropped} of {len(prices)} dates missing a price for some symbol.", flush=True)
        if len(prices) and (not len(common) or common.index[-1] != prices.index[-1]):
            latest = prices.iloc[-1]
            missing = ", ".join(map(str, latest[latest.isna()].index[:20]))
            print(f"WARNING: latest date {prices.index[-1]} dropped; no price for: {missing}", flush=True)
    return common


def _analyse_symbol(job):
    symbol, dates, prices, truth, jump_dates = job
    returns = np.diff(np.log(prices))
    regime, _, _ = analyse_regimes(returns, truth)
    event_info, negatives, positives = analyse_events(dates, returns, jump_dates)
    return regime, event_info, negatives, positives, analyse_backtest(dates, prices)


def _analyse_symbols(jobs):
    if len(jobs) < 32:
        yield from map(_analyse_symbol, jobs)
        return
    workers = min(8, os.cpu_count() or 1)
    with ProcessPoolExecutor(max_workers=workers) as pool:
        for completed, result in enumerate(pool.map(_analyse_symbol, jobs), start=1):
            if completed % 25 == 0 or completed == len(jobs):
                print(f"Analysed {completed}/{len(jobs)} symbols.", flush=True)
            yield result


LEADERS = 5
LEADER_COLUMNS = ("code", "name", "close", "change_pct", "value_twd")


def market_leaders(rows: list[list[Any]]) -> dict[str, list[list[Any]]]:
    """The day's biggest gains, biggest losses and highest turnover, from securities that published both a close and a change."""
    pick = [MARKET_COLUMNS.index(name) for name in LEADER_COLUMNS]
    quoted = [[row[i] for i in pick] for row in rows if row[pick[2]] is not None and row[pick[3]] is not None]
    # Many stocks stop at the same daily limit: the one that traded more comes first, then the lower code.
    ranked = lambda key, keep: sorted((r for r in quoted if keep(r)), key=lambda r: (key(r), -(r[4] or 0), r[0]))[:LEADERS]  # noqa: E731
    return {
        "up": ranked(lambda r: -r[3], lambda r: r[3] > 0),
        "down": ranked(lambda r: r[3], lambda r: r[3] < 0),
        "active": ranked(lambda r: 0, lambda r: r[4] is not None and r[4] > 0),
    }


def market_day(twse: dict[str, Any], market: dict[str, Any]) -> dict[str, Any] | None:
    """How the whole market closed: advancers, decliners and the index. None when the exchange file is missing."""
    if not market["rows"]:
        return None
    changes = [row[MARKET_COLUMNS.index("change_pct")] for row in market["rows"]]
    up, down = (sum(c is not None and c * sign > 0 for c in changes) for sign in (1, -1))
    latest = twse["market"][-1] if twse["market"] and twse["market"][-1]["date"] == market["trade_date"] else {}
    return {
        "date": market["trade_date"], "up": up, "down": down, "flat": len(changes) - up - down,
        "taiex": latest.get("taiex"), "taiex_change": latest.get("change"),
        "leaders": market_leaders(market["rows"]),
    }


def summary_payload(overview: dict[str, Any], regimes: dict[str, Any], market: dict[str, Any] | None = None) -> dict[str, Any]:
    """The few figures the home page shows, so it opens without the full price history."""
    rows = []
    for series in overview["symbols"]:
        symbol = series["symbol"]
        regime = regimes["symbols"][symbol]
        volatility = [-math.inf if v is None else v for v in regime["vol_annual"]]
        previous, last = series["close"][-2:]
        rows.append(
            {
                "symbol": symbol,
                "name": series["name"],
                "is_control": series["is_control"],
                "close": last,
                "change": _num(last / previous - 1, 6),
                "tense": regime["current"]["state"] == volatility.index(max(volatility)),
                **{key: overview["backtest_summary"][symbol][key] for key in ("pbo", "oos_sharpe_stitched", "buy_hold_sharpe_oos")},
            }
        )
    return {"date": overview["dates"][-1], "market": market, "symbols": rows}


def export(
    out_dir: Path,
    cleaned_path: Path | None = None,
    twse_path: Path | None = None,
    *,
    us_prices: pd.DataFrame | None = None,
) -> dict[str, str]:
    config = load_config()
    input_bytes = Path(cleaned_path or project_path(config["data"]["cleaned_path"])).read_bytes()
    cleaned = pd.read_csv(io.BytesIO(input_bytes), dtype={"symbol": "string"})
    cleaned = cleaned.sort_values(["symbol", "date"], kind="stable")
    simulated = bool((cleaned.get("data_source", pd.Series(["sample"])) == "sample").all())
    provider = str(config.get("api", {}).get("provider", "unknown"))
    prices = cleaned.pivot(index="date", columns="symbol", values="close").sort_index()
    excluded = documented_suspensions(prices) if not simulated and provider == "finmind" else []
    if excluded:
        codes = [entry["symbol"] for entry in excluded]
        print(f"Documented suspensions excluded from the common calendar: {', '.join(codes)}.", flush=True)
        prices = prices.drop(columns=codes)
    wide = common_trading_days(prices)
    if len(wide) < MIN_HISTORY_DAYS:
        raise InsufficientHistoryError(f"Need at least {MIN_HISTORY_DAYS} common trading days; got {len(wide)}.")
    dates = list(wide.index)
    names = NAMES | config.get("api", {}).get("sampled_names", {})
    source_quality = _finmind_source_quality(config, provider, simulated)
    sample_dir = project_path(config["data"]["sample_market_path"]).parent
    truth_states = None
    truth_jumps: pd.DataFrame | None = None
    if simulated and (sample_dir / "regimes_truth.csv").exists():
        truth_frame = pd.read_csv(sample_dir / "regimes_truth.csv").set_index("date").reindex(dates)
        order = {r[0]: i for i, r in enumerate(REGIMES)}
        truth_states = truth_frame["state"].map(order).to_numpy()[1:].astype(int)
        truth_jumps = pd.read_csv(sample_dir / "injected_events.csv", dtype={"symbol": "string"})

    overview: dict[str, Any] = {"dates": dates, "symbols": [], "backtest_summary": {}}
    regimes_payload: dict[str, Any] = {"labels": list(STATE_LABELS), "symbols": {}}
    events_payload: dict[str, Any] = {"threshold": EVENT_Z, "window": list(events.WINDOW), "symbols": {}}
    backtest_payload: dict[str, Any] = {"symbols": {}}
    stress_payload: dict[str, Any] = {"defaults": STRESS_DEFAULTS, "parity": []}
    pooled_negative: list[tuple[str, np.ndarray]] = []
    pooled_positive: list[tuple[str, np.ndarray]] = []
    control_events = 0
    matched = injected_total = detected_total = 0

    jobs = [
        (
            symbol,
            dates,
            wide[symbol].to_numpy(dtype=float),
            truth_states if symbol != CONTROL_SYMBOL else None,
            set(truth_jumps.loc[truth_jumps["symbol"] == symbol, "date"]) if truth_jumps is not None else None,
        )
        for symbol in wide.columns
    ]
    for job, result in zip(jobs, _analyse_symbols(jobs), strict=True):
        symbol, _, prices, _, jump_dates = job
        regime, event_info, negatives, positives, backtest_result = result
        returns = np.diff(np.log(prices))
        is_control = symbol == CONTROL_SYMBOL
        if is_control:
            control_events += len(negatives) + len(positives)
        else:
            pooled_negative += negatives
            pooled_positive += positives
        if jump_dates is not None:
            matched += sum(1 for e in event_info["events"] if e["injected"])
            injected_total += len(jump_dates)
            detected_total += len(event_info["events"])
        losses = -(np.exp(returns) - 1)
        var95, cvar95 = risk.var_cvar(losses, 0.95)
        overview["symbols"].append(
            {
                "symbol": symbol,
                "name": names.get(symbol, symbol),
                "is_control": is_control,
                "close": _nums(prices, 4),
                "total_return": _num(prices[-1] / prices[0] - 1, 4),
                "vol_annual": _num(returns.std(ddof=1) * math.sqrt(stats.TRADING_DAYS), 4),
                "sharpe": _num(stats.sharpe(np.exp(returns) - 1), 3),
                "max_drawdown": _num(stats.max_drawdown(np.exp(returns) - 1), 4),
                "var95_daily": _num(var95, 5),
                "cvar95_daily": _num(cvar95, 5),
            }
        )
        regimes_payload["symbols"][symbol] = regime
        events_payload["symbols"][symbol] = event_info
        backtest_payload["symbols"][symbol] = backtest_result
        overview["backtest_summary"][symbol] = {
            "pbo": backtest_result["pbo"],
            "oos_sharpe_stitched": backtest_result["oos_sharpe_stitched"],
            "buy_hold_sharpe_oos": backtest_result["buy_hold_sharpe_oos"],
            "best_full_sharpe": backtest_result["full_sharpe"][backtest_result["best_full"]],
        }
        if symbol in ("0050", CONTROL_SYMBOL):
            stress_payload["parity"] += stress_parity(symbol, returns)

    events_payload["study"] = {"negative": _study_payload(pooled_negative), "positive": _study_payload(pooled_positive)}
    events_payload["control_events"] = control_events
    events_payload["validation"] = (
        {
            "injected": injected_total,
            "detected": detected_total,
            "matched": matched,
            "recall": _num(matched / injected_total, 3) if injected_total else None,
            "precision": _num(matched / detected_total, 3) if detected_total else None,
            "truth_rebound": {"days": REBOUND_DAYS, "per_day": REBOUND_PER_DAY, "jumps_per_stock": JUMPS_PER_STOCK},
        }
        if truth_jumps is not None
        else None
    )

    if simulated:
        source_label = "Reproducible synthetic test data"
        market_sources = [{"label": "合成資料產生器（測試用 fixture）", "url": "https://github.com/Lily09-project/market-anomaly-dashboard"}]
    elif provider == "finmind":
        source_label = "FinMind public historical daily prices"
        market_sources = [
            {"label": "FinMind API 文件（免 token 公開存取）", "url": "https://finmind.github.io/quickstart/"},
            {"label": "0050 官方 1 拆 4 分割公告（2025-06-18）", "url": "https://api.yuantafunds.com/ECImage/ECBackstage/file/2025-06-17/ca6610a73d444bc09bc2035df79bfd25.pdf"},
            {"label": "聯昌 2431 減資換股公告（2026-12-14）", "url": "https://www.nstock.tw/news/article_m?id=577341"},
            {"label": "FinMind TaiwanStockPrice 資料集欄位與涵蓋範圍", "url": "https://finmind.github.io/tutor/TaiwanMarket/Technical/"},
            {"label": "證交所個股日成交資訊資料集（政府資料開放平臺）", "url": "https://data.gov.tw/dataset/11549"},
            {"label": "政府資料開放授權條款－第 1 版", "url": "https://data.gov.tw/license"},
        ]
    else:
        source_label = "Configured market data API"
        market_sources = []
    provenance = {
        "data_source": source_label,
        "provider": provider,
        "is_simulated": simulated,
        "seed": int(config["project"]["random_state"]),
        "range": {"start": dates[0], "end": dates[-1]},
        "trading_days": len(dates),
        "symbols": list(wide.columns),
        "excluded_suspensions": excluded,
        "source_quality": source_quality,
        "price_basis": {
            **PRICE_BASIS,
            "splits": [action for action in PRICE_BASIS["splits"] if (
                (cleaned["symbol"] == action["symbol"]) & (cleaned["date"] >= action["effective_date"])
            ).any()],
        } if not simulated and provider == "finmind" else None,
        "input_sha256": hashlib.sha256(input_bytes).hexdigest(),
        "truth": {"regimes": truth_states is not None, "injected_events": truth_jumps is not None},
        "disclaimer": config["project"]["disclaimer"],
        "sources": market_sources + [
            {"label": "Bailey 等人（2017）The Probability of Backtest Overfitting", "url": "https://doi.org/10.21314/JCF.2016.322"},
            {"label": "Bailey 與 López de Prado（2014）The Deflated Sharpe Ratio", "url": "https://doi.org/10.3905/jpm.2014.40.5.094"},
        ],
    }

    twse = twse_payload(config, wide, simulated, twse_path)
    if twse["status"] == "ok":
        provenance["sources"] = _unique_sources(market_sources + twse["sources"] + provenance["sources"][len(market_sources):])

    taiwan_prices = cleaned.loc[cleaned["symbol"].ne(CONTROL_SYMBOL)]
    us_names = config.get("forecast", {}).get("us_symbols", {})
    market_wide = market_wide_payload(twse["trade_date"], simulated, twse_path)
    files = {
        "summary.json": summary_payload(overview, regimes_payload, market_day(twse, market_wide)),
        "overview.json": overview,
        "regimes.json": regimes_payload,
        "events.json": events_payload,
        "backtest.json": backtest_payload,
        "stress.json": stress_payload,
        "provenance.json": provenance,
        "twse.json": twse,
        "twse_market.json": market_wide,
        "forecast.json": {
            "is_simulated": simulated,
            "us_requested": len(us_names),
            "volatility": {
                "tw": volatility_forecast.market_forecast(taiwan_prices, names),
                "us": volatility_forecast.market_forecast(us_prices, us_names),
            },
        },
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    hashes = {name: _write_json(out_dir / name, payload) for name, payload in files.items()}
    _write_json(out_dir / "manifest.json", {"schema_version": SCHEMA_VERSION, "files": hashes})
    return hashes


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    for name, digest in export(project_path(args.out)).items():
        print(f"{name} {digest}")


if __name__ == "__main__":
    main()
