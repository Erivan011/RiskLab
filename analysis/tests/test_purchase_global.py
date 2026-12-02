import contextlib
import importlib.util
import io
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

spec=importlib.util.spec_from_file_location('purchase_pipeline',Path(__file__).resolve().parents[1]/'scripts/purchase_pipeline.py')
pipeline=importlib.util.module_from_spec(spec)
spec.loader.exec_module(pipeline)

class GlobalPurchases(unittest.TestCase):
    def test_global_generation_is_deterministic_and_brl_is_fixed(self):
        rows=pipeline.generate()
        self.assertEqual(rows,pipeline.generate())
        self.assertEqual(len(rows),800)
        self.assertEqual(len({r['country'] for r in rows}),20)
        self.assertEqual(len({r['currency'] for r in rows}),10)
        for r in rows:
            if r['currency']=='BRL':
                self.assertEqual(r['budgetFx'],1)
                self.assertEqual(r['actualFx'],1)
    def test_cli_database_default_uses_system_tempdir(self):
        args = pipeline.build_parser().parse_args([])
        self.assertEqual(args.database, Path(tempfile.gettempdir()) / 'risklab-purchases.sqlite')
        self.assertFalse(str(args.database).startswith('/tmp/'))

    def test_legacy_schema_migration_and_repeated_load(self):
        with tempfile.TemporaryDirectory() as d:
            db=Path(d)/'legacy.sqlite';out=Path(d)/'report.json'
            with contextlib.closing(sqlite3.connect(db)) as con, con:
                con.execute('CREATE TABLE fact_purchase(id TEXT PRIMARY KEY, sku TEXT, category TEXT, supplier TEXT, currency TEXT, order_date TEXT, promised_date TEXT, delivery_date TEXT, due_date TEXT, paid_date TEXT, budget_qty INTEGER, actual_qty INTEGER, budget_price REAL, actual_price REAL, budget_fx REAL, actual_fx REAL, budget_brl REAL, actual_brl REAL)')
            with contextlib.redirect_stdout(io.StringIO()):
                pipeline.run(out,db);pipeline.run(out,db)
            result=json.loads(out.read_text(encoding='utf-8'))
            self.assertEqual(result['run']['changedRows'],0)
            self.assertEqual(result['run']['unchangedRows'],800)
            with contextlib.closing(sqlite3.connect(db)) as con:
                total=con.execute('SELECT SUM(actual_brl) FROM fact_purchase').fetchone()[0]
                self.assertAlmostEqual(total,result['run']['actualBrl'],places=2)
                self.assertEqual(con.execute("SELECT COUNT(DISTINCT country) FROM fact_purchase").fetchone()[0],20)
                self.assertEqual(con.execute("SELECT COUNT(*) FROM fact_purchase WHERE row_sha256 IS NOT NULL").fetchone()[0],800)
