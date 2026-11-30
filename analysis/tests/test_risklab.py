import contextlib
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
import warnings
import numpy as np
import pandas as pd
from risklab.data import parse_series, portfolio_returns, warehouse
from risklab.risk import (
    BACKTEST_SCHEMA,
    risk_forecasts,
    coverage_tests,
    summarize_backtests,
    historical_summary,
    block_bootstrap,
)
from risklab.volatility import design, walk_forward, scores


class RiskTests(unittest.TestCase):
    def setUp(self):
        rng = np.random.default_rng(11)
        self.returns = pd.Series(rng.normal(0, .01, 900), index=pd.bdate_range('2018-01-01', periods=900))

    def test_risk_predictions_cannot_see_current_or_future_returns(self):
        before = risk_forecasts(self.returns)
        changed = self.returns.copy()
        changed.iloc[400:] = .5
        after = risk_forecasts(changed)
        day = str(self.returns.index[400].date())
        np.testing.assert_allclose(before.loc[before.date <= day, ['var', 'es']], after.loc[after.date <= day, ['var', 'es']])
        self.assertTrue((before.training_end < before.date).all())

    def test_expected_shortfall_is_in_the_tail(self):
        rows = risk_forecasts(self.returns)
        self.assertTrue((rows.es >= rows['var']).all())

    def test_no_breaches_and_all_breaches_are_numerically_valid(self):
        for flags in ([False] * 250, [True] * 250):
            result = coverage_tests(flags)
            self.assertTrue(np.isfinite(result['kupiec_pvalue']))
            self.assertIsNone(result['independence_pvalue'])

    def test_drawdown_includes_initial_capital(self):
        self.assertAlmostEqual(historical_summary(pd.Series([-.1, .05]))['max_drawdown'], -.1)

    def test_block_bootstrap_is_reproducible(self):
        a = block_bootstrap(self.returns, simulations=200)
        b = block_bootstrap(self.returns, simulations=200)
        self.assertEqual(a, b)
        self.assertGreaterEqual(a['es'], a['var'])

    def test_current_target_is_absent_from_features(self):
        original = design(self.returns)
        changed = self.returns.copy()
        changed.iloc[400:] = .3
        modified = design(changed)
        np.testing.assert_allclose(original.drop(columns='target').loc[:self.returns.index[400]],
                                   modified.drop(columns='target').loc[:self.returns.index[400]])

    def test_walk_forward_does_not_fit_on_future_targets(self):
        before = walk_forward(self.returns, '2021-01-01')
        self.assertTrue((before.gradient_boosting > 0).all())
        changed = self.returns.copy()
        cutoff = pd.Timestamp('2021-02-01')
        changed.loc[cutoff:] = .2
        after = walk_forward(changed, '2021-01-01')
        np.testing.assert_allclose(before.loc[:cutoff, 'gradient_boosting'], after.loc[:cutoff, 'gradient_boosting'])

    def test_short_or_empty_risk_forecasts_returns_typed_schema_and_empty_summary(self):
        empty_series = pd.Series([], dtype=float, index=pd.DatetimeIndex([]))
        exact_window = self.returns.iloc[:252]
        for series in (empty_series, exact_window):
            bt = risk_forecasts(series)
            self.assertTrue(bt.empty)
            self.assertEqual(list(bt.columns), list(BACKTEST_SCHEMA.keys()))
            for col, dtype in BACKTEST_SCHEMA.items():
                self.assertEqual(str(bt[col].dtype), dtype)
            self.assertEqual(summarize_backtests(bt, '2021-01-01', '2022-12-31'), [])

    def test_summarize_backtests_handles_empty_frame_and_empty_range(self):
        self.assertEqual(summarize_backtests(pd.DataFrame(), '2021-01-01', '2022-12-31'), [])
        bt = risk_forecasts(self.returns.iloc[:260])
        self.assertEqual(summarize_backtests(bt, '2099-01-01', '2099-12-31'), [])

    def test_coverage_tests_validates_expected_rate(self):
        flags = [False] * 10 + [True]
        for bad in (0, -0.1, 1, 1.2, float('nan'), True, False):
            with self.assertRaises(ValueError):
                coverage_tests(flags, expected_rate=bad)

    def test_historical_summary_rejects_short_or_non_finite_series(self):
        for bad in (
            pd.Series([], dtype=float),
            pd.Series([0.01]),
            pd.Series([0.01, float('nan'), -0.02]),
            pd.Series([0.01, float('inf')]),
        ):
            with self.assertRaises(ValueError):
                historical_summary(bad)

    def test_block_bootstrap_validates_confidence_and_history(self):
        for bad_conf in (0, -0.1, 1, 1.2, float('nan'), True, False):
            with self.assertRaises(ValueError):
                block_bootstrap(self.returns, simulations=200, confidence=bad_conf)
        with self.assertRaises(ValueError):
            block_bootstrap([0.01, float('nan'), 0.02, -0.01, 0.0], simulations=200)
        with self.assertRaises(ValueError):
            block_bootstrap(np.zeros((5, 2)), simulations=200)
        res = block_bootstrap(self.returns, simulations=200, confidence=0.95)
        self.assertEqual(res['confidence'], 0.95)
        self.assertGreaterEqual(res['es'], res['var'])

    def test_walk_forward_and_scores_handle_empty_and_short_series_cleanly(self):
        expected_cols = [
            'squared_lag_1', 'variance_5', 'variance_20', 'variance_60',
            'abs_mean_20', 'ewma', 'target', 'rolling_20', 'gradient_boosting',
        ]
        short_dt = self.returns.iloc[:60]
        short_range = pd.Series(np.zeros(20), index=pd.RangeIndex(20))
        empty_dt = pd.Series([], dtype=float, index=pd.DatetimeIndex([]))
        future_only = self.returns.iloc[:120]
        for series in (short_dt, short_range, empty_dt, future_only):
            wf = walk_forward(series, validation_start='2025-01-01')
            self.assertTrue(wf.empty)
            self.assertEqual(list(wf.columns), expected_cols)
            for col in expected_cols:
                self.assertEqual(str(wf[col].dtype), 'float64')
            with warnings.catch_warnings(record=True) as caught:
                warnings.simplefilter('always')
                self.assertEqual(scores(wf), [])
                self.assertEqual(caught, [])

        # Series > 60 observations with < 500 pre-validation observations still raises ValueError.
        insufficient_train = self.returns.iloc[:120]
        with self.assertRaises(ValueError):
            walk_forward(insufficient_train, validation_start=str(insufficient_train.index[70].date()))


class DataTests(unittest.TestCase):
    def test_rejects_nonpositive_prices_and_duplicate_dates(self):
        for rows in ([{'data':'01/01/2020','valor':'0'}],
                     [{'data':'01/01/2020','valor':'4'}] * 2):
            with self.assertRaises(ValueError):
                parse_series(json.dumps(rows).encode())

    def test_weight_validation_and_no_calendar_fill(self):
        prices = pd.DataFrame({'USD':[4., 4.4], 'EUR':[5., 5.]}, index=pd.to_datetime(['2020-01-01','2020-01-03']))
        result = portfolio_returns(prices, [.5, .5])
        self.assertEqual(len(result), 1)
        self.assertAlmostEqual(result.iloc[0], .05)
        with self.assertRaises(ValueError):
            portfolio_returns(prices, [.8, .8])

    def test_warehouse_closes_sqlite_handle_cleanly_on_windows(self):
        dates = pd.bdate_range('2020-01-01', periods=260)
        prices = pd.DataFrame({'USD': np.full(260, 5.0), 'EUR': np.full(260, 6.0)}, index=dates)
        returns = portfolio_returns(prices, [0.5, 0.5])
        populated_bt = risk_forecasts(returns)
        empty_bt = risk_forecasts(returns.iloc[:252])
        for bt in (populated_bt, empty_bt):
            with tempfile.TemporaryDirectory() as tmpdir:
                db_path = Path(tmpdir) / 'warehouse.sqlite'
                warehouse(db_path, prices, returns, bt)
                with contextlib.closing(sqlite3.connect(db_path)) as con:
                    count = con.execute('SELECT COUNT(*) FROM risk_backtests').fetchone()[0]
                    self.assertEqual(count, len(bt))


if __name__ == '__main__':
    unittest.main()
