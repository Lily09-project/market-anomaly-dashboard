from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from run_all import run
from src import export_web
from src.analytics import risk

FILES = ("summary.json", "overview.json", "regimes.json", "events.json", "backtest.json", "stress.json", "provenance.json", "twse.json", "twse_market.json", "forecast.json")


@pytest.fixture(scope="module", autouse=True)
def isolate_sample_inputs(tmp_path_factory: pytest.TempPathFactory):
    root = tmp_path_factory.mktemp("sample-pipeline")
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr("src.utils.PROJECT_ROOT", root)
        yield


@pytest.fixture(scope="module")
def exported(tmp_path_factory: pytest.TempPathFactory) -> Path:
    out = tmp_path_factory.mktemp("web-data")
    run("sample", out_dir=out)
    return out


def _load(path: Path, name: str):
    return json.loads((path / name).read_text(encoding="utf-8"))


def test_sample_preprocessing_is_reproducible() -> None:
    """Generating and cleaning the sample data twice yields identical bytes (cheap half of the reproducibility check).

    The export half is checked by test_cli_writes_to_the_requested_directory, which compares an
    independent export with the module fixture; CI additionally diffs two complete pipeline runs.
    """
    from src.generate_sample_data import generate_sample_data
    from src.preprocess import preprocess_data
    from src.utils import load_config

    config = load_config()
    generate_sample_data(config)
    first = preprocess_data(config, mode="sample").read_bytes()
    generate_sample_data(config)
    second = preprocess_data(config, mode="sample").read_bytes()
    assert first == second


def test_manifest_hashes_match(exported: Path) -> None:
    manifest = _load(exported, "manifest.json")
    assert manifest["schema_version"] == export_web.SCHEMA_VERSION
    assert set(manifest["files"]) == set(FILES)
    for name, digest in manifest["files"].items():
        assert hashlib.sha256((exported / name).read_bytes()).hexdigest() == digest


def test_overview_has_aligned_series(exported: Path) -> None:
    overview = _load(exported, "overview.json")
    assert len(overview["symbols"]) == 4
    for s in overview["symbols"]:
        assert len(s["close"]) == len(overview["dates"])
        assert s["cvar95_daily"] >= s["var95_daily"]
    assert [s["is_control"] for s in overview["symbols"]].count(True) == 1


def test_summary_repeats_the_full_files(exported: Path) -> None:
    summary = _load(exported, "summary.json")
    overview = _load(exported, "overview.json")
    regimes = _load(exported, "regimes.json")["symbols"]
    assert summary["date"] == overview["dates"][-1]
    assert [row["symbol"] for row in summary["symbols"]] == [s["symbol"] for s in overview["symbols"]]
    for row, series in zip(summary["symbols"], overview["symbols"], strict=True):
        previous, last = series["close"][-2:]
        assert row["close"] == last
        assert row["change"] == pytest.approx(last / previous - 1, abs=1e-6)
        tested = overview["backtest_summary"][row["symbol"]]
        assert {key: row[key] for key in ("pbo", "oos_sharpe_stitched", "buy_hold_sharpe_oos")} == {
            key: tested[key] for key in ("pbo", "oos_sharpe_stitched", "buy_hold_sharpe_oos")
        }
        regime = regimes[row["symbol"]]
        highest = max(v for v in regime["vol_annual"] if v is not None)
        assert row["tense"] == (regime["vol_annual"][regime["current"]["state"]] == highest)


def test_summary_counts_the_whole_market_of_that_day(exported: Path) -> None:
    day = _load(exported, "summary.json")["market"]
    market = _load(exported, "twse_market.json")
    changes = [row[4] for row in market["rows"]]
    assert day["date"] == market["trade_date"]
    assert (day["up"], day["down"]) == (sum(c > 0 for c in changes), sum(c < 0 for c in changes))
    assert day["up"] + day["down"] + day["flat"] == len(market["rows"])
    assert day["taiex"] == _load(exported, "twse.json")["market"][-1]["taiex"]


def test_market_day_leaves_out_what_the_exchange_did_not_publish() -> None:
    row = lambda change: ["1101", "台泥", 30.0, None, change, None, None, None, None, None, None]  # noqa: E731
    market = {"trade_date": "2026-12-24", "rows": [row(0.01), row(-0.02), row(0.0), row(None)]}
    stale = {"market": [{"date": "2026-12-23", "taiex": 37271.13, "change": -1396.36}]}
    # A security without a published change is neither up nor down, and an index of another day is not this day's.
    day = export_web.market_day(stale, market)
    assert day.pop("leaders") == {"up": [["1101", "台泥", 30.0, 0.01, None]], "down": [["1101", "台泥", 30.0, -0.02, None]], "active": []}
    assert day == {"date": "2026-12-24", "up": 1, "down": 1, "flat": 2, "taiex": None, "taiex_change": None}
    assert export_web.market_day({"market": []}, {"trade_date": None, "rows": []}) is None


def test_market_leaders_rank_the_day_and_settle_ties_by_turnover() -> None:
    row = lambda code, change, value, close=10.0: [code, code, close, None, change, value, None, None, None, None, None]  # noqa: E731
    rows = [
        row("1101", 0.1, 5e6), row("1102", 0.1, 9e8), row("1103", 0.1, 5e6), row("1104", 0.02, 7e9), row("1105", 0.03, None), row("1106", 0.01, 1e6),
        row("2201", -0.1, 1e6), row("2202", -0.01, 3e6), row("3301", 0.0, 6e9), row("4401", None, 9e9), row("4402", 0.09, 9e9, None),
    ]
    leaders = export_web.market_leaders(rows)
    codes = {name: [r[0] for r in group] for name, group in leaders.items()}
    # No published change or close means no rank, whatever its turnover; an unchanged stock can still be the most traded.
    assert codes == {"up": ["1102", "1101", "1103", "1105", "1104"], "down": ["2201", "2202"], "active": ["1104", "3301", "1102", "1101", "1103"]}
    assert leaders["up"][0] == ["1102", "1102", 10.0, 0.1, 9e8]


def test_summary_leaders_repeat_the_exchange_file(exported: Path) -> None:
    leaders = _load(exported, "summary.json")["market"]["leaders"]
    rows = {row[0]: row for row in _load(exported, "twse_market.json")["rows"]}
    changes = sorted((row[4] for row in rows.values()), reverse=True)
    assert [r[3] for r in leaders["up"]] == [c for c in changes[:5] if c > 0]
    assert [r[3] for r in leaders["down"]] == [c for c in changes[::-1][:5] if c < 0]
    assert [r[4] for r in leaders["active"]] == sorted((row[5] for row in rows.values()), reverse=True)[:5]
    assert all(entry == [rows[entry[0]][i] for i in (0, 1, 2, 4, 5)] for group in leaders.values() for entry in group)


def test_regimes_recover_the_truth_and_flag_the_control(exported: Path) -> None:
    payload = _load(exported, "regimes.json")["symbols"]
    for symbol, regime in payload.items():
        assert all(abs(sum(row) - 1) < 1e-3 for row in regime["transition"])
        assert regime["vol_annual"] == sorted(regime["vol_annual"])
        assert regime["segments"][0][0] == 0
        if symbol == "RANDOM":
            assert regime["accuracy"] is None
            assert regime["bic_choice"] == 1  # no evidence of regimes in a random walk
        else:
            assert regime["accuracy"] >= 0.8
            assert sum(map(sum, regime["confusion"])) == regime["segments"][-1][1] + 1


def test_event_study_finds_the_injected_rebound(exported: Path) -> None:
    payload = _load(exported, "events.json")
    validation = payload["validation"]
    assert validation["recall"] >= 0.7 and validation["precision"] >= 0.8
    negative = payload["study"]["negative"]
    assert negative["post_low"][2] > 0  # CAR(+1..+3) after negative shocks is significantly positive
    positive = payload["study"]["positive"]
    assert positive["post_low"][2] <= 0 <= positive["post_high"][2]
    assert payload["control_events"] == 0


def test_backtest_reports_overfitting_metrics(exported: Path) -> None:
    payload = _load(exported, "backtest.json")["symbols"]
    for result in payload.values():
        n = len(result["grid"])
        assert len(result["is_sharpe"]) == len(result["oos_sharpe"]) == n
        assert 0 <= result["pbo"] <= 1
        assert 0 <= result["dsr"]["dsr"] <= 1
        assert result["causal_check"] == "passed"
        folds = result["walk_forward"]
        assert all(a["test_end"] < b["test_start"] or a["test_end"] <= b["test_start"] for a, b in zip(folds, folds[1:]))
        assert all(f["train_start"] < f["test_start"] for f in folds)


def test_backtest_exports_unavailable_pbo_when_all_strategies_tie() -> None:
    dates = pd.date_range("2023-01-01", periods=631).strftime("%Y-%m-%d").tolist()
    result = export_web.analyse_backtest(dates, np.full(len(dates), 100.0))
    assert result["pbo"] is None
    assert result["pbo_tied_share"] == 1
    assert result["logits"] == []


def test_stress_parity_cases_reproduce(exported: Path) -> None:
    overview = _load(exported, "overview.json")
    closes = {s["symbol"]: s["close"] for s in overview["symbols"]}
    for case in _load(exported, "stress.json")["parity"]:
        import numpy as np

        returns = np.diff(np.log(np.array(closes[case["symbol"]])))
        summary = risk.summarise(risk.block_bootstrap(returns, case["horizon"], case["block"], case["paths"], case["seed"]))
        assert summary["var95"] == pytest.approx(case["var95"], abs=1e-12)
        assert summary["cvar99"] == pytest.approx(case["cvar99"], abs=1e-12)


def test_finmind_source_quality_requires_matching_real_source_metadata(tmp_path: Path) -> None:
    raw_dir = tmp_path / "raw"
    raw_dir.mkdir()
    raw_path = raw_dir / "market_finmind.csv"
    raw_path.write_text("date,symbol,close\\n2026-01-02,2330,100\\n", encoding="utf-8")
    digest = hashlib.sha256(raw_path.read_bytes()).hexdigest()
    metadata_path = tmp_path / "source_metadata.json"
    metadata_path.write_text(json.dumps({
        "provider": "finmind", "status": "success", "data_source": "API Data",
        "is_simulated_data": False, "row_count": 1, "source_row_count": 2,
        "excluded_no_trade_rows": 1, "data_file_sha256": digest,
    }), encoding="utf-8")
    config = {"data": {"raw_dir": raw_dir, "source_metadata_path": metadata_path}}
    assert export_web._finmind_source_quality(config, "finmind", False) == {
        "source_row_count": 2, "usable_price_rows": 1, "excluded_no_trade_rows": 1,
    }
    raw_path.write_text("tampered", encoding="utf-8")
    with pytest.raises(ValueError, match="does not match"):
        export_web._finmind_source_quality(config, "finmind", False)


def test_provenance_marks_simulated_data(exported: Path) -> None:
    provenance = _load(exported, "provenance.json")
    assert provenance["is_simulated"] is True
    assert provenance["source_quality"] is None
    assert provenance["truth"] == {"regimes": True, "injected_events": True}
    assert "不構成任何投資建議" in provenance["disclaimer"]
    # Source labels are shown verbatim on the data page, so they must be readable there.
    assert all(any("一" <= ch <= "鿿" for ch in source["label"]) for source in provenance["sources"])
    assert len({source["url"] for source in provenance["sources"]}) == len(provenance["sources"])


def test_short_history_fails_clearly(exported: Path, tmp_path: Path) -> None:
    from src.utils import load_config, project_path

    cleaned = pd.read_csv(project_path(load_config()["data"]["cleaned_path"]), dtype={"symbol": "string"})
    short = cleaned[cleaned["date"] >= "2025-06-01"]
    path = tmp_path / "short.csv"
    short.to_csv(path, index=False)
    with pytest.raises(export_web.InsufficientHistoryError):
        export_web.export(tmp_path / "out", cleaned_path=path)


def test_cli_writes_to_the_requested_directory(exported: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr("sys.argv", ["export_web", "--out", str(tmp_path / "cli")])
    export_web.main()
    assert (tmp_path / "cli" / "manifest.json").exists()
    assert "overview.json" in capsys.readouterr().out
    # An independent export must match the fixture byte for byte (export reproducibility).
    for name in (*FILES, "manifest.json"):
        assert (exported / name).read_bytes() == (tmp_path / "cli" / name).read_bytes(), name


def stress_fixture(exported: Path) -> dict:
    """What web/src/lib/fixtures/stress-parity.json must contain."""
    closes = {s["symbol"]: s["close"] for s in _load(exported, "overview.json")["symbols"]}
    parity = _load(exported, "stress.json")["parity"]
    return {"closes": {symbol: closes[symbol] for symbol in sorted({c["symbol"] for c in parity})}, "parity": parity}


def test_web_stress_fixture_matches_the_export(exported: Path) -> None:
    """The Vitest parity test reads this fixture; regenerate it when the export changes."""
    fixture = Path(__file__).resolve().parents[1] / "web" / "src" / "lib" / "fixtures" / "stress-parity.json"
    assert json.loads(fixture.read_text(encoding="utf-8")) == stress_fixture(exported), (
        "stale fixture: run `python -c \"from tests.test_export_web import write_stress_fixture; write_stress_fixture()\"`"
    )


def write_stress_fixture() -> None:
    root = Path(__file__).resolve().parents[1]
    payload = stress_fixture(root / "web" / "public" / "data")
    text = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    (root / "web" / "src" / "lib" / "fixtures" / "stress-parity.json").write_text(text + "\n", encoding="utf-8", newline="\n")


def test_twse_preview_is_labelled_sample_and_skips_the_control(exported: Path) -> None:
    twse = _load(exported, "twse.json")
    assert twse["status"] == "sample"
    assert twse["sources"] == []
    assert export_web.CONTROL_SYMBOL not in twse["symbols"]
    assert twse["trade_date"] == _load(exported, "overview.json")["dates"][-1]


def test_twse_unavailable_without_a_snapshot(tmp_path: Path) -> None:
    wide = pd.DataFrame({"2330": [1.0, 2.0]}, index=["2026-01-02", "2026-01-05"])
    payload = export_web.twse_payload({"data": {"raw_dir": tmp_path}}, wide, False, None)
    assert payload["status"] == "unavailable"
    assert payload["symbols"] == {} and payload["market"] == []


def test_twse_cross_check_uses_unadjusted_finmind_close(tmp_path: Path) -> None:
    pd.DataFrame({"date": ["2026-10-29", "2026-10-29"], "symbol": ["2330", "2317"], "close": [2415.0, 250.0]}).to_csv(tmp_path / "market_finmind.csv", index=False)
    snapshot = {
        "trade_date": "2026-10-29",
        "daily": {s: {"close": c, "change": 0.0, "volume_shares": 1.0, "value_twd": 1.0} for s, c in (("2330", 2415.0), ("2317", 248.0), ("0050", 107.25))},
        "valuation": {"2330": {"pe": 27.99, "dividend_yield_pct": 0.91, "pb": 9.74}},
        "margin": {s: {"margin_balance": 10.0, "margin_previous": 4.0, "short_balance": 1.0, "short_previous": 3.0} for s in ("2330", "2317", "0050")},
        "market": [{"date": "2026-10-29", "taiex": 46368.33, "change": -667.25, "value_twd": 8.2e11}],
    }
    path = tmp_path / "twse_snapshot.json"
    path.write_text(json.dumps(snapshot), encoding="utf-8")
    wide = pd.DataFrame({"0050": [1.0], "2317": [1.0], "2330": [1.0]}, index=["2026-10-29"])
    payload = export_web.twse_payload({"data": {"raw_dir": tmp_path}}, wide, False, path)
    rows = payload["symbols"]
    assert payload["status"] == "ok"
    assert rows["2330"]["cross_check"] == {"finmind_close": 2415.0, "match": True}
    assert rows["2317"]["cross_check"] == {"finmind_close": 250.0, "match": False}
    assert rows["0050"]["cross_check"] is None and rows["0050"]["pe"] is None
    assert rows["2330"]["margin_change"] == 6.0 and rows["2330"]["short_change"] == -2.0


def test_market_wide_preview_is_labelled_and_seeded(exported: Path) -> None:
    market = _load(exported, "twse_market.json")
    assert market["status"] == "sample" and market["sources"] == []
    assert market["columns"][:3] == ["code", "name", "close"]
    assert len(market["rows"]) == export_web.SAMPLE_MARKET_ROWS
    assert all(len(row) == len(market["columns"]) for row in market["rows"])
    assert market["trade_date"] == _load(exported, "twse.json")["trade_date"]


def test_market_wide_unavailable_without_a_snapshot() -> None:
    payload = export_web.market_wide_payload(None, False, None)
    assert payload["status"] == "unavailable" and payload["rows"] == []


def test_current_regime_uses_the_latest_posterior_not_the_viterbi_end() -> None:
    # Two short-lived calm states share the mass, so the sticky turbulent state
    # can end the Viterbi path while holding only 10% of the latest posterior
    # (the case seen on 2882 in the 2026-11-02 production snapshot).
    probabilities = np.array([
        [0.10, 0.30, 0.60],
        [0.62, 0.28, 0.10],
        [0.55, 0.35, 0.10],
        [0.622, 0.28, 0.098],
    ])
    assert export_web.current_regime(probabilities) == {"state": 0, "probability": 0.622, "days": 3}


def test_exported_current_state_is_the_most_probable_one(exported: Path) -> None:
    for regime in _load(exported, "regimes.json")["symbols"].values():
        current = regime["current"]
        assert current["probability"] >= 1 / export_web.N_STATES
        assert current["days"] >= 1


def test_sources_are_listed_once_with_readable_labels() -> None:
    sources = [
        {"label": "A", "url": "https://example.test/a"},
        {"label": "B", "url": "https://example.test/licence"},
        {"label": "B again", "url": "https://example.test/licence"},
    ]
    assert export_web._unique_sources(sources) == sources[:2]
    for source in (*export_web.TWSE_SOURCES,):
        assert any("一" <= ch <= "鿿" for ch in source["label"]), source


def test_web_reads_the_schema_version_this_exporter_writes() -> None:
    source = (Path(__file__).resolve().parents[1] / "web" / "src" / "lib" / "data.ts").read_text(encoding="utf-8")
    match = re.search(r'DATA_SCHEMA_VERSION = "([^"]+)"', source)
    assert match is not None and match.group(1) == export_web.SCHEMA_VERSION


def test_equity_export_includes_true_last_day_for_both_curves() -> None:
    import numpy as np
    from src.analytics import backtest
    from src.export_web import MIN_HISTORY_DAYS, analyse_backtest

    for extra_days in [0, backtest.WALK_FORWARD_TEST]:
        count = MIN_HISTORY_DAYS + extra_days
        prices = 100 * np.exp(np.cumsum(np.sin(np.arange(count) / 7) * 0.012 + 0.001))
        dates = [f"day-{i}" for i in range(count)]
        result = analyse_backtest(dates, prices)
        folds = result["walk_forward"]
        equity = result["equity"]
        start = dates.index(folds[0]["test_start"])
        end = dates.index(folds[-1]["test_end"])
        grid = backtest.parameter_grid()
        matrix = backtest.returns_matrix(prices, grid)
        positions = np.column_stack([backtest.crossover_positions(prices, f, s)[:-1] for f, s in grid])
        _, returns = backtest.walk_forward(matrix, positions=positions)
        assert equity["dates"][0] == dates[start]
        assert equity["dates"][-1] == dates[end]
        assert dates[start : end + 1 : equity["step"]] == equity["dates"][: ((end - start) // equity["step"]) + 1]
        assert len(equity["dates"]) == len(equity["walk_forward"]) == len(equity["buy_hold"])
        assert equity["walk_forward"][-1] == pytest.approx(np.prod(1 + returns), abs=5.01e-5)
        assert equity["buy_hold"][-1] == pytest.approx(prices[end] / prices[start - 1], abs=5.01e-5)


def test_common_trading_days_reports_a_dropped_latest_date(capsys) -> None:
    from src.export_web import common_trading_days

    prices = pd.DataFrame(
        {"1111": [10.0, 11.0, 12.0], "2222": [20.0, None, None]},
        index=["2026-01-02", "2026-01-05", "2026-01-06"],
    )
    common = common_trading_days(prices)

    assert list(common.index) == ["2026-01-02"]
    out = capsys.readouterr().out
    assert "dropped 2 of 3 dates" in out
    assert "latest date 2026-01-06 dropped; no price for: 2222" in out


def test_documented_suspensions_never_exclude_unknown_gaps_or_returned_symbols():
    from src.export_web import documented_suspensions

    panel = pd.DataFrame(
        {"2330": [10.0, 11.0, 12.0], "2431": [20.0, None, 21.0], "2222": [30.0, None, None]},
        index=["2026-12-02", "2026-12-11", "2026-12-14"],
    )
    assert [item["symbol"] for item in documented_suspensions(panel.iloc[:2])] == ["2431"]
    assert documented_suspensions(panel) == []
    assert documented_suspensions(panel.assign(**{"2431": [20.0, None, None]})) == []


def test_common_trading_days_is_quiet_when_nothing_is_dropped(capsys) -> None:
    from src.export_web import common_trading_days

    prices = pd.DataFrame({"1111": [10.0, 11.0]}, index=["2026-01-02", "2026-01-05"])
    assert common_trading_days(prices).equals(prices)
    assert capsys.readouterr().out == ""
