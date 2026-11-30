import contextlib
import importlib.util
import io
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from unittest import mock


ROOT = Path(__file__).resolve().parents[2]
SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"


def load_script(name):
    path = SCRIPTS_DIR / f"{name}.py"
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ScriptsSmokeTests(unittest.TestCase):
    def test_purchase_pipeline_smoke_and_clean_tempdir(self):
        mod = load_script("purchase_pipeline")
        with tempfile.TemporaryDirectory() as tmpdir:
            out = Path(tmpdir) / "purchase.json"
            db = Path(tmpdir) / "purchase.sqlite"
            with contextlib.redirect_stdout(io.StringIO()):
                mod.run(out, db)
            data = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual(data["run"]["rows"], 800)
            self.assertEqual(data["run"]["changedRows"], 800)

    def test_market_warehouse_ingest_idempotency_and_clean_tempdir(self):
        mod = load_script("market_warehouse")
        payload = (ROOT / "web" / "market-snapshot.json").read_bytes()
        with tempfile.TemporaryDirectory() as tmpdir:
            db = Path(tmpdir) / "market.sqlite"
            first = mod.ingest(payload, db)
            second = mod.ingest(payload, db)
            self.assertGreater(first["accepted"], 0)
            self.assertEqual(first["changed"], first["accepted"])
            self.assertEqual(second["changed"], 0)

    def test_operations_warehouse_load_and_clean_tempdir(self):
        mod = load_script("operations_warehouse")
        src = ROOT / "web" / "trade-demo.json"
        expected_ops = len(json.loads(src.read_text(encoding="utf-8"))["operations"])
        with tempfile.TemporaryDirectory() as tmpdir:
            db = Path(tmpdir) / "operations.sqlite"
            loaded = mod.load(src, db)
            self.assertEqual(loaded, expected_ops)
            with contextlib.closing(sqlite3.connect(db)) as con:
                count = con.execute("SELECT COUNT(*) FROM fact_operation").fetchone()[0]
                self.assertEqual(count, expected_ops)

    def test_portfolio_reference_cli_and_sqlite_clean_tempdir(self):
        mod = load_script("portfolio_reference")
        with tempfile.TemporaryDirectory() as tmpdir:
            out = Path(tmpdir) / "portfolio.json"
            db = Path(tmpdir) / "portfolio.sqlite"
            argv = ["portfolio_reference.py", "--output", str(out), "--sqlite", str(db)]
            with mock.patch.object(sys, "argv", argv), contextlib.redirect_stdout(io.StringIO()):
                mod.main()
            results = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual([r["policy"] for r in results], ["daily", "buyhold"])
            with contextlib.closing(sqlite3.connect(db)) as con:
                count = con.execute("SELECT COUNT(*) FROM portfolio_forecasts").fetchone()[0]
                self.assertEqual(count, sum(len(r["evaluation"]) for r in results))

    def test_volatility_experiment_evaluate_and_clean_tempdir(self):
        market_mod = load_script("market_warehouse")
        vol_mod = load_script("volatility_experiment")
        payload = (ROOT / "web" / "market-snapshot.json").read_bytes()
        with tempfile.TemporaryDirectory() as tmpdir:
            db = Path(tmpdir) / "vol.sqlite"
            market_mod.ingest(payload, db)
            rows = vol_mod.evaluate(db, "USD")
            self.assertGreater(len(rows), 0)
            self.assertEqual({r["model"] for r in rows}, {"baseline", "rolling20", "ewma"})

    def test_terminal_quant_report_run_and_clean_tempdir(self):
        mod = load_script("terminal_quant_report")
        src = ROOT / "web" / "market-snapshot.json"
        with tempfile.TemporaryDirectory() as tmpdir:
            out = Path(tmpdir) / "quant.json"
            with contextlib.redirect_stdout(io.StringIO()):
                mod.run(src, out)
            report = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual(set(report["currencies"].keys()), {"USD", "EUR", "GBP"})


if __name__ == "__main__":
    unittest.main()
