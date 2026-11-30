import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import {
  REPO_ROOT,
  checkPendingContract,
  hasPythonModules,
  readJson,
  resolvePython,
  withTempDir,
} from './helpers.mjs';

// ============================================================================
// FA-4: React Terminal — Purchases, Shapley, Replay & Cross-Filters
// ============================================================================

test('T1-4.1 FA-4: Full dataset Shapley accounting identity and run totals reconcile', async () => {
  const { slice } = await import('../../frontend/src/data.mjs');
  const { shapleyPurchases } = await import('../../web/purchase-engine.mjs');
  const data = await readJson('web/purchase-research.json');

  const fullSlice = slice(data, 10, {});
  const shapley = shapleyPurchases(data.rows);

  assert.equal(fullSlice.cumOrders, 800);
  assert.ok(Math.abs(fullSlice.cumBilled - data.run.actualBrl) < 0.01);
  assert.ok(Math.abs(fullSlice.cumBudget - data.run.budgetBrl) < 0.01);
  assert.ok(Math.abs(shapley.residual) < 1e-7);
  assert.ok(
    Math.abs(
      fullSlice.cumBudget +
        fullSlice.fxEffect +
        fullSlice.priceEffect +
        fullSlice.volEffect +
        fullSlice.mixEffect -
        fullSlice.cumBilled,
    ) < 1e-7,
  );
});

test('T1-4.2 FA-4: Order-level Shapley reconciliation and M2 signedBrl / drawer fields', async (t) => {
  const dataMod = await import('../../frontend/src/data.mjs');
  const { shapleyPurchases } = await import('../../web/purchase-engine.mjs');
  const data = await readJson('web/purchase-research.json');

  const allOrders = dataMod.orders(data, 10, {});
  assert.equal(allOrders.length, 800);
  for (const ord of allOrders) {
    assert.equal(ord.sha256, data.run.sha256);
    const raw = data.rows.find((r) => r.id === ord.poId);
    const s = shapleyPurchases([raw]);
    const total =
      ord.budgetBrl +
      ord.shapleyFxBrl +
      ord.shapleyPriceBrl +
      ord.shapleyVolBrl +
      s.effects.mix +
      s.rounding;
    assert.ok(Math.abs(total - ord.billedBrl) < 0.01, `PO ${ord.poId} mismatch`);
  }

  await checkPendingContract(t, 'M2 data.mjs signedBrl & extra drawer fields', async () => {
    assert.equal(typeof dataMod.signedBrl, 'function', 'signedBrl export missing');
    assert.match(dataMod.signedBrl(1234.5), /^\+R\$\s*1\.234,50$/);
    assert.match(dataMod.signedBrl(-1234.5), /^-R\$\s*1\.234,50$/);
    const sample = allOrders[0];
    for (const field of [
      'rounding',
      'sku',
      'promisedDate',
      'deliveryDate',
      'dueDate',
      'paidDate',
      'budgetQty',
      'actualQty',
      'budgetPrice',
      'actualPrice',
    ]) {
      assert.ok(field in sample, `orders() missing M2 field ${field}`);
    }
  });
});

test('T1-4.3 FA-4: costBridge waterfall connects Orcamento to Realizado across all currencies', async () => {
  const { slice, costBridge } = await import('../../frontend/src/data.mjs');
  const data = await readJson('web/purchase-research.json');

  for (const filter of [{}, ...data.currencies.map((currency) => ({ currency }))]) {
    const s = slice(data, 10, filter);
    const bars = costBridge({
      budget: s.cumBudget,
      fx: s.fxEffect,
      volume: s.volEffect,
      price: s.priceEffect,
      mix: s.mixEffect,
    });
    assert.equal(bars.length, 6);
    assert.deepEqual(
      bars.map((b) => b.etapa),
      ['Orçamento', 'Câmbio', 'Volume', 'Preço', 'Composição', 'Realizado'],
    );
    assert.equal(bars[0].Delta, s.cumBudget);
    assert.ok(Math.abs(bars.at(-1).Delta - s.cumBilled) < 1e-7);
  }
});

test('T1-4.4 FA-4: Supplier Wilson 95% intervals and payables aging buckets reconcile', async () => {
  const { suppliers } = await import('../../frontend/src/data.mjs');
  const { agePayables } = await import('../../web/purchase-engine.mjs');
  const data = await readJson('web/purchase-research.json');

  const list = suppliers(data, 10, {});
  assert.equal(list.length, 20);
  for (const sup of list) {
    assert.ok(sup.wilsonLower >= 0 && sup.wilsonLower <= sup.onTimePct + 1e-9);
    assert.ok(sup.onTimePct <= sup.wilsonUpper + 1e-9 && sup.wilsonUpper <= 100);
    assert.ok(sup.delivered <= sup.totalOrders);
  }

  const aging = agePayables(data.rows, data.asOf);
  assert.equal(aging.length, 4);
  const unpaidTotal = data.rows
    .filter((r) => !r.paidDate || r.paidDate > data.asOf)
    .reduce((sum, r) => sum + r.actualBrl, 0);
  const agingTotal = aging.reduce((sum, b) => sum + b.value, 0);
  assert.ok(Math.abs(agingTotal - unpaidTotal) < 0.01);
});

test('T1-4.5 FA-4: Hedge neutralization what-if reduces FX variance at 85% effectiveness', async () => {
  const { slice } = await import('../../frontend/src/data.mjs');
  const data = await readJson('web/purchase-research.json');

  const s = slice(data, 10, {});
  const hedgeRatioPct = 80;
  const fxSaved = Math.round(s.fxEffect * (hedgeRatioPct / 100) * 0.85);
  const adjFx = s.fxEffect - fxSaved;
  const adjBilled = s.cumBudget + adjFx + s.volEffect + s.priceEffect + s.mixEffect;

  assert.ok(fxSaved > 0);
  assert.ok(adjFx < s.fxEffect);
  assert.ok(Math.abs(s.cumBilled - adjBilled - fxSaved) < 1e-6);
});

test('T1-4.6 FA-4: Command palette matching and replay censoring behave deterministically', async () => {
  const { replayCutoff, observedPurchases, commandMatches } = await import(
    '../../web/terminal-state.mjs'
  );
  const data = await readJson('web/purchase-research.json');

  assert.equal(replayCutoff(1, data.asOf), '2026-01-31');
  assert.equal(replayCutoff(10, data.asOf), '2026-10-28');
  const jan = observedPurchases(data.rows, replayCutoff(1, data.asOf));
  assert.equal(jan.length, 80);
  assert.ok(jan.every((r) => !r.deliveryDate || r.deliveryDate <= '2026-01-31'));
  assert.ok(jan.every((r) => !r.paidDate || r.paidDate <= '2026-01-31'));

  const commands = [
    { id: 'kupiec', label: 'Backtest Kupiec', keywords: 'var cobertura' },
    { id: 'bridge', label: 'Ponte de Composição', keywords: 'waterfall shapley' },
  ];
  assert.equal(commandMatches(commands, 'kupiec').length, 1);
  assert.equal(commandMatches(commands, 'composicao').length, 1);
});

// ============================================================================
// FA-5: React Terminal — Quant Backtest, NDF Carry, Global Matrix & Pipeline
// ============================================================================

test('T1-5.1 FA-5: Quant report backtest validates USD, EUR, GBP 99% VaR/ES and Kupiec diagnostics', async () => {
  const report = await readJson('web/terminal-quant-report.json');
  assert.equal(report.version, 1);
  assert.equal(report.confidence, 0.99);
  assert.equal(report.window, 252);
  assert.equal(report.dfStudent, 5);

  for (const sym of ['USD', 'EUR', 'GBP']) {
    const c = report.currencies[sym];
    assert.ok(c.spot > 0);
    assert.ok(c.latest.student_es >= c.latest.student);
    for (const model of ['gaussian', 'cornish_fisher', 'student']) {
      const b = c.backtests[model];
      assert.equal(b.observations, 206);
      assert.ok(b.kupiecP >= 0 && b.kupiecP <= 1);
      assert.equal(b.exceptions.length, b.breaches);
      for (const ex of b.exceptions) {
        assert.ok(ex.trainingEnd < ex.date);
        assert.ok(ex.lossRate > ex.forecastRate);
      }
    }
  }
});

test('T1-5.2 FA-5: Quant volatility report provides 10 monthly EWMA/GARCH forecasts and parameters', async () => {
  const report = await readJson('web/terminal-quant-report.json');
  assert.match(report.sourceSha256, /^[0-9a-f]{64}$/);
  for (const sym of ['USD', 'EUR', 'GBP']) {
    const vol = report.currencies[sym].volatility;
    assert.equal(vol.monthly.length, 10);
    assert.equal(vol.monthly[0].month, '2026-01');
    assert.equal(vol.monthly.at(-1).month, '2026-10');
    assert.equal(vol.parameters.alpha, 0.09);
    assert.equal(vol.parameters.beta, 0.89);
    assert.equal(vol.parameters.lambda_, 0.94);
    assert.ok(vol.scores.ewma.rmseVariance > 0);
    assert.ok(Number.isFinite(vol.scores.garch.meanQlike));
  }
});

test('T1-5.3 FA-5: NDF carry illustration formula matches 63/252 domestic and 90/360 foreign conventions', async () => {
  const report = await readJson('web/terminal-quant-report.json');
  const spot = report.currencies.USD.spot;
  const cdi = 0.1125;
  const sofr = 0.0485;
  const ndf = Number(((spot * (1 + cdi) ** (63 / 252)) / (1 + (sofr * 90) / 360)).toFixed(4));
  const reference = Number(((5.714 * 1.1125 ** (63 / 252)) / (1 + (0.0485 * 90) / 360)).toFixed(4));
  assert.ok(ndf > spot);
  assert.equal(reference, 5.798);
});

test('T1-5.4 FA-5: GlobalExposure country x currency matrix and HHI reconcile to full actualBrl', async () => {
  const { selectRows } = await import('../../frontend/src/data.mjs');
  const data = await readJson('web/purchase-research.json');

  const rows = selectRows(data, 10, {});
  const total = rows.reduce((acc, r) => acc + r.actualBrl, 0);
  const countries = [...new Set(rows.map((r) => r.country))];
  const currencies = [...new Set(rows.map((r) => r.currency))];
  assert.equal(countries.length, 20);
  assert.equal(currencies.length, 10);

  const byCountry = new Map();
  const matrix = new Map();
  for (const r of rows) {
    byCountry.set(r.country, (byCountry.get(r.country) ?? 0) + r.actualBrl);
    const key = `${r.country}|${r.currency}`;
    matrix.set(key, (matrix.get(key) ?? 0) + r.actualBrl);
  }
  const countrySum = [...byCountry.values()].reduce((a, b) => a + b, 0);
  const matrixSum = [...matrix.values()].reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(countrySum - data.run.actualBrl) < 0.01);
  assert.ok(Math.abs(matrixSum - data.run.actualBrl) < 0.01);

  const hhi = Math.round(
    [...byCountry.values()].reduce((acc, v) => acc + (v / total) ** 2, 0) * 10000,
  );
  assert.ok(hhi > 0 && hhi <= 10000);
});

test('T1-5.5 FA-5: Pipeline provenance counts, reconciliation, and SQL index query plan are intact', async () => {
  const { slice } = await import('../../frontend/src/data.mjs');
  const data = await readJson('web/purchase-research.json');
  const s = slice(data, 10, {});

  assert.equal(data.run.rows, 800);
  assert.equal(data.run.invalidRows, 0);
  assert.equal(data.run.duplicateIds, 0);
  assert.match(data.run.sha256, /^[0-9a-f]{64}$/);
  assert.ok(Math.abs(data.run.actualBrl - data.run.budgetBrl - s.cumVariance) < 0.01);
  assert.ok(data.run.queryPlan.some((line) => line.includes('USING INDEX')));
});

// ============================================================================
// FA-6: Standalone Editorial Lab & Cash Lab Bootstrap
// ============================================================================

test('T1-6.1 FA-6: Built editorial.html and index.html have populated SVGs and valid embedded JSON', async () => {
  const [editorialHtml, indexHtml] = await Promise.all([
    fs.readFile(path.resolve(REPO_ROOT, 'web/editorial.html'), 'utf8'),
    fs.readFile(path.resolve(REPO_ROOT, 'web/index.html'), 'utf8'),
  ]);

  for (const html of [editorialHtml, indexHtml]) {
    assert.doesNotMatch(html, /__[A-Z_]+__/);
    assert.match(html, /<svg[^>]+id="profile"[^>]*>[\s\S]*?<path/);
    assert.match(html, /<svg[^>]+id="waterfall"[^>]*>[\s\S]*?<rect/);
    const jsonMatch = html.match(/<script type="application\/json" id="editorial-input">([\s\S]*?)<\/script>/);
    assert.ok(jsonMatch, 'Missing #editorial-input script tag');
    const embedded = JSON.parse(jsonMatch[1]);
    assert.equal(embedded.horizon, 90);
    assert.ok(Array.isArray(embedded.operations) && embedded.operations.length > 0);
  }
  assert.match(editorialHtml, /<style>[\s\S]*?<\/style>/);
  assert.doesNotMatch(editorialHtml, /<script[^>]*src=/);
});

test('T1-6.2 FA-6: editorialState computes USD-only shock and leaves source portfolio immutable', async () => {
  const { editorialState } = await import('../../design/editorial-model.mjs');
  const demo = await readJson('web/trade-demo.json');
  const input = {
    operations: demo.operations,
    receipts: demo.receipts,
    asOf: demo.asOf,
    openingCashBrl: demo.openingCashBrl,
    rates: { USD: 5.5, EUR: 6.1, GBP: 7.3 },
    horizon: 90,
  };
  const before = JSON.stringify(input);
  const state = editorialState(input, 0.1);

  assert.equal(JSON.stringify(input), before);
  for (const row of state.analysis.rows.filter((r) => r.currency !== 'USD')) {
    assert.equal(row.shockImpactCents, 0);
  }
  assert.equal(state.fundingCents, Math.max(0, -state.analysis.minimumCashCents));
  assert.ok(state.fundingCents >= state.baseFundingCents);
});

test('T1-6.3 FA-6: Editorial 0%, 50%, 100% USD hedge hypothesis table and markup reconcile', async () => {
  const { editorialState, hedgeMarkup } = await import('../../design/editorial-model.mjs');
  const demo = await readJson('web/trade-demo.json');
  const input = {
    operations: demo.operations,
    receipts: demo.receipts,
    asOf: demo.asOf,
    openingCashBrl: demo.openingCashBrl,
    rates: { USD: 5.5, EUR: 6.1, GBP: 7.3 },
    horizon: 90,
  };

  const state = editorialState(input, 0.2);
  assert.deepEqual(
    state.hedges.map((h) => h.coverage),
    [0, 50, 100],
  );
  const full = state.hedges[2];
  assert.equal(full.analysis.shockImpactCents, 0);
  assert.equal(full.costPoints[0], full.costPoints[2]);
  const markup = hedgeMarkup(state);
  assert.match(markup, /0%/);
  assert.match(markup, /50%/);
  assert.match(markup, /100%/);
});

test('T1-6.4 FA-6: Editorial waterfall SVG and 13-week x 3-currency maturity heatmap render 39 cells', async () => {
  const { editorialState, waterfallSvg, heatmapMarkup } = await import(
    '../../design/editorial-model.mjs'
  );
  const demo = await readJson('web/trade-demo.json');
  const input = {
    operations: demo.operations,
    receipts: demo.receipts,
    asOf: demo.asOf,
    openingCashBrl: demo.openingCashBrl,
    rates: { USD: 5.5, EUR: 6.1, GBP: 7.3 },
    horizon: 90,
  };
  const state = editorialState(input, 0.1);
  const wf = waterfallSvg(state, input);
  assert.match(wf, /Caixa inicial/);
  assert.match(wf, /Recebimentos/);
  assert.match(wf, /Saldo final/);

  const hm = heatmapMarkup(state, input);
  const weekMatches = hm.match(/class="week"/g) || [];
  const cellMatches = hm.match(/class="cell"/g) || [];
  assert.equal(weekMatches.length, 13);
  assert.equal(cellMatches.length, 39);
  assert.match(hm, /aria-label="USD, semana 1:/);
});

test('T1-6.5 FA-6: Cash Lab 1000-path paired bootstrap is deterministic with p05 <= median <= p95', async () => {
  const { analyticsMarket } = await import('../../web/analytics-market.mjs');
  const { simulateCash } = await import('../../web/cash-bootstrap.mjs');
  const demo = await readJson('web/trade-demo.json');
  const snapshot = await readJson('web/market-snapshot.json');
  const market = analyticsMarket(snapshot, new Date('2026-10-28T15:00:00Z'));
  const rates = Object.fromEntries(
    ['USD', 'EUR', 'GBP'].map((c) => [c, snapshot.currencies[c].points.at(-1).value]),
  );
  const input = {
    operations: demo.operations,
    receipts: demo.receipts,
    asOf: demo.asOf,
    openingCashBrl: demo.openingCashBrl,
    rates,
    horizon: 90,
  };
  const rows = market.rows.filter((r) => r.date >= '2026-01-01');
  const params = { input, rows, paths: 1000, seed: 2026, coverage: 50, premiumBps: 50 };

  const sim1 = simulateCash(params);
  const sim2 = simulateCash(params);
  assert.deepEqual(sim1, sim2);
  assert.equal(sim1.band.length, input.horizon + 1);
  assert.equal(sim1.traces.length, 24);
  assert.ok(sim1.deficitProbability >= 0 && sim1.deficitProbability <= 1);
  for (const pt of sim1.band) {
    assert.ok(pt.p05 <= pt.median && pt.median <= pt.p95);
  }
  const endDate = sim1.band.at(-1).date;
  const expectedPremium = input.operations
    .filter((o) => o.status !== 'paid' && o.dueDate <= endDate)
    .reduce((sum, o) => sum + o.amount * input.rates[o.currency] * 0.5 * 0.005, 0);
  assert.ok(Math.abs(sim1.premium - expectedPremium) < 1e-6);
});

// ============================================================================
// FA-7: Standalone Analytics, Data Explorer & Operations Labs
// ============================================================================

test('T1-7.1 FA-7: analytics.html embeds valid dataset and analyzePortfolio satisfies Euler attribution', async () => {
  const { analyzePortfolio } = await import('../../web/portfolio-analytics.mjs');
  const html = await fs.readFile(path.resolve(REPO_ROOT, 'web/analytics.html'), 'utf8');
  const match = html.match(/<script id="analytics-dataset" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(match, 'Missing #analytics-dataset in web/analytics.html');
  const dataset = JSON.parse(match[1]);
  assert.ok(dataset.rows.length > 600);

  const result = analyzePortfolio({
    ...dataset,
    weights: [0.5, 0.3, 0.2],
    window: 252,
    confidence: 0.95,
    capital: 10000,
    feeBps: 5,
    policy: 'daily',
    benchmarkIndex: -1,
  });
  assert.ok(result.evaluation.length >= 2);
  assert.ok(result.totalFees > 0);
  const volSum = result.diagnostic.components.reduce((s, c) => s + c.volatilityContribution, 0);
  const esSum = result.diagnostic.components.reduce((s, c) => s + c.esContribution, 0);
  assert.ok(Math.abs(volSum - result.diagnostic.annualizedVolatility) < 1e-8);
  assert.ok(Math.abs(esSum - result.diagnostic.esRate) < 1e-8);
});

test('T1-7.2 FA-7: analyticsReport, analyticsJson, and analyticsCsv export coherent audit artifacts', async () => {
  const { analyzePortfolio, portfolioStress } = await import('../../web/portfolio-analytics.mjs');
  const { analyticsReport, analyticsJson, analyticsCsv } = await import(
    '../../web/analytics-report.mjs'
  );
  const { analyticsMarket } = await import('../../web/analytics-market.mjs');
  const snapshot = await readJson('web/market-snapshot.json');
  const dataset = analyticsMarket(snapshot, new Date('2026-10-28T15:00:00Z'));

  const result = analyzePortfolio({
    ...dataset,
    weights: [0.5, 0.3, 0.2],
    window: 252,
    confidence: 0.95,
    capital: 10000,
    feeBps: 5,
    policy: 'daily',
    benchmarkIndex: 0,
    startDate: '2026-01-01',
    endDate: '2026-10-28',
  });
  const stress = portfolioStress(result, [-0.1, -0.1, -0.1]);

  const html = analyticsReport(result, stress);
  assert.match(html, /Salvar PDF/);
  assert.match(html, new RegExp(result.startDate));
  assert.match(html, new RegExp(result.endDate));

  const parsedJson = JSON.parse(analyticsJson(result, stress));
  assert.equal(parsedJson.evaluation.length, result.evaluation.length);
  assert.deepEqual(parsedJson.stress, stress);

  const csvLines = analyticsCsv(result).split('\r\n');
  assert.match(csvLines[0], /^"date","training_start","training_end",/);
  assert.equal(csvLines.length, result.evaluation.length + 1);
});

test('T1-7.3 FA-7: auditMarket and exploreSeries produce exact alignment and histogram counts', async () => {
  const { auditMarket, exploreSeries } = await import('../../web/data-quality.mjs');
  const snapshot = await readJson('web/market-snapshot.json');

  const audit = auditMarket(snapshot);
  assert.equal(audit.audits.length, 3);
  assert.ok(audit.rows.length > 150);

  const stats = exploreSeries(audit.rows, 0);
  const binTotal = stats.bins.reduce((s, b) => s + b.count, 0);
  assert.equal(binTotal, stats.count);
  assert.ok(Math.abs(stats.correlations[0] - 1) < 1e-12);
  assert.equal(stats.worst.length, 5);
  for (let i = 1; i < stats.worst.length; i++) {
    assert.ok(stats.worst[i].values[0] >= stats.worst[i - 1].values[0]);
  }
});

test('T1-7.4 FA-7: Operations CSV round-trip preserves portfolio cash and scenario totals', async () => {
  const { serializeCsv, parseCsv } = await import('../../web/trade-csv.mjs');
  const { analyzeTrade } = await import('../../web/trade-engine.mjs');
  const demo = await readJson('web/trade-demo.json');
  const rates = { USD: 5.342, EUR: 5.9515, GBP: 7.1059 };

  const csvText = serializeCsv(demo.operations);
  const roundTripped = parseCsv(csvText);
  assert.equal(roundTripped.length, demo.operations.length);

  const baseInput = {
    rates,
    shocks: { USD: 0.1, EUR: 0, GBP: 0 },
    asOf: demo.asOf,
    openingCashBrl: demo.openingCashBrl,
    receipts: demo.receipts,
    horizon: 90,
  };
  const a1 = analyzeTrade({ ...baseInput, operations: demo.operations });
  const a2 = analyzeTrade({ ...baseInput, operations: roundTripped });
  assert.equal(a2.totalCents, a1.totalCents);
  assert.equal(a2.minimumCashCents, a1.minimumCashCents);
});

test('T1-7.5 FA-7: evaluateDesk Euler ES attribution and companyShock Suzano reconciliation hold', async () => {
  const { evaluateDesk } = await import('../../web/desk-engine.mjs');
  const { companyShock } = await import('../../web/company-engine.mjs');
  const snapshot = await readJson('web/market-snapshot.json');
  const suzano = await readJson('web/suzano-case.json');

  const series = {
    USD: snapshot.currencies.USD.points,
    EUR: snapshot.currencies.EUR.points,
    GBP: snapshot.currencies.GBP.points,
  };
  const desk = evaluateDesk(series, [100000, 50000, 20000], [0.5, 0.25, 0], [0.1, 0.05, 0], 50000);
  const esSum = desk.contributions.reduce((s, c) => s + c.es, 0);
  assert.ok(Math.abs(esSum - desk.baseline.esBrl) < 1e-6);

  const shockRes = companyShock(suzano, 0.1);
  assert.equal(shockRes.reconciled, true);
  assert.equal(shockRes.assets + shockRes.liabilities, shockRes.net);
  assert.ok(shockRes.effects.every((e) => e.kind !== 'derivative'));
});

// ============================================================================
// FA-8: Python CLI, SQLite Warehouse & Quant Pipeline
// ============================================================================

test('T1-8.1 FA-8: purchase_pipeline.py CLI generates deterministic 800-row JSON and SQLite warehouse', async () => {
  const python = resolvePython();
  assert.ok(python, 'Python 3.12 runtime must be available for stdlib purchase_pipeline.py');

  await withTempDir(async (dir) => {
    const outJson = path.join(dir, 'purchases.json');
    const dbPath = path.join(dir, 'purchases.sqlite');
    const proc = spawnSync(
      python,
      ['analysis/scripts/purchase_pipeline.py', '--output', outJson, '--database', dbPath],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 20000, windowsHide: true },
    );
    assert.equal(proc.status, 0, proc.stderr);
    const runSummary = JSON.parse(proc.stdout.trim());
    assert.equal(runSummary.rows, 800);
    assert.equal(runSummary.changedRows, 800);

    const report = JSON.parse(await fs.readFile(outJson, 'utf8'));
    assert.equal(report.rows.length, 800);
    assert.equal(report.countries.length, 20);
    assert.equal(report.currencies.length, 10);

    const dbCheck = spawnSync(
      python,
      [
        '-c',
        'import json, sqlite3, sys; db=sqlite3.connect(sys.argv[1]); cnt,tot=db.execute("SELECT COUNT(*), ROUND(SUM(actual_brl),2) FROM fact_purchase").fetchone(); db.close(); print(json.dumps({"cnt":cnt,"tot":tot}))',
        dbPath,
      ],
      { encoding: 'utf8', timeout: 10000, windowsHide: true },
    );
    assert.equal(dbCheck.status, 0, dbCheck.stderr);
    const sqlStats = JSON.parse(dbCheck.stdout.trim());
    assert.equal(sqlStats.cnt, 800);
    assert.equal(sqlStats.tot, report.run.actualBrl);
  });
});

test('T1-8.2 FA-8: purchase_pipeline.py migrates legacy schema and re-runs idempotently', async () => {
  const python = resolvePython();
  assert.ok(python, 'Python 3.12 runtime must be available');

  await withTempDir(async (dir) => {
    const outJson = path.join(dir, 'purchases.json');
    const dbPath = path.join(dir, 'legacy.sqlite');
    const initLegacy = spawnSync(
      python,
      [
        '-c',
        'import sqlite3, sys; db=sqlite3.connect(sys.argv[1]); db.executescript("CREATE TABLE fact_purchase(id TEXT PRIMARY KEY, sku TEXT, category TEXT, supplier TEXT, currency TEXT, order_date TEXT, promised_date TEXT, delivery_date TEXT, due_date TEXT, paid_date TEXT, budget_qty INTEGER, actual_qty INTEGER, budget_price REAL, actual_price REAL, budget_fx REAL, actual_fx REAL, budget_brl REAL, actual_brl REAL); CREATE TABLE purchase_runs(id INTEGER PRIMARY KEY, executed_at TEXT, rows INTEGER, sha256 TEXT);"); db.close()',
        dbPath,
      ],
      { encoding: 'utf8', timeout: 10000, windowsHide: true },
    );
    assert.equal(initLegacy.status, 0, initLegacy.stderr);

    const r1 = spawnSync(
      python,
      ['analysis/scripts/purchase_pipeline.py', '--output', outJson, '--database', dbPath],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 20000, windowsHide: true },
    );
    assert.equal(r1.status, 0, r1.stderr);
    const s1 = JSON.parse(r1.stdout.trim());
    assert.equal(s1.changedRows, 800);

    const r2 = spawnSync(
      python,
      ['analysis/scripts/purchase_pipeline.py', '--output', outJson, '--database', dbPath],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 20000, windowsHide: true },
    );
    assert.equal(r2.status, 0, r2.stderr);
    const s2 = JSON.parse(r2.stdout.trim());
    assert.equal(s2.changedRows, 0);
    assert.equal(s2.unchangedRows, 800);
    assert.equal(s2.sha256, s1.sha256);
  });
});

test('T1-8.3 FA-8: terminal_quant_report.py CLI materializes valid V4 quant report', async (t) => {
  const pyMods = hasPythonModules(['numpy', 'scipy']);
  if (!pyMods.available) {
    t.skip(`Python modules unavailable (${pyMods.missing.join(', ')}); skipping terminal_quant_report.py`);
    return;
  }
  await withTempDir(async (dir) => {
    const outPath = path.join(dir, 'quant-report.json');
    const proc = spawnSync(
      pyMods.python,
      [
        'analysis/scripts/terminal_quant_report.py',
        '--input',
        'web/market-snapshot.json',
        '--output',
        outPath,
      ],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 30000, windowsHide: true },
    );
    assert.equal(proc.status, 0, proc.stderr);
    const report = JSON.parse(await fs.readFile(outPath, 'utf8'));
    for (const sym of ['USD', 'EUR', 'GBP']) {
      assert.equal(report.currencies[sym].backtests.gaussian.observations, 206);
      assert.ok(report.currencies[sym].latest.student_es >= report.currencies[sym].latest.student);
    }
  });
});

test('T1-8.4 FA-8: market_warehouse.py CLI ingests snapshot incrementally into SQLite', async () => {
  const python = resolvePython();
  assert.ok(python, 'Python 3.12 runtime must be available for stdlib market_warehouse.py');

  await withTempDir(async (dir) => {
    const dbPath = path.join(dir, 'market.sqlite');
    const r1 = spawnSync(
      python,
      [
        'analysis/scripts/market_warehouse.py',
        '--input',
        'web/market-snapshot.json',
        '--database',
        dbPath,
      ],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 20000, windowsHide: true },
    );
    assert.equal(r1.status, 0, r1.stderr);
    const s1 = JSON.parse(r1.stdout.trim());
    assert.ok(s1.changed > 0);
    assert.equal(s1.invalid, 0);
    assert.equal(s1.duplicates, 0);

    const r2 = spawnSync(
      python,
      [
        'analysis/scripts/market_warehouse.py',
        '--input',
        'web/market-snapshot.json',
        '--database',
        dbPath,
      ],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 20000, windowsHide: true },
    );
    assert.equal(r2.status, 0, r2.stderr);
    const s2 = JSON.parse(r2.stdout.trim());
    assert.equal(s2.changed, 0);
    assert.equal(s2.sha256, s1.sha256);

    const runCountProc = spawnSync(
      python,
      [
        '-c',
        'import sqlite3, sys; db=sqlite3.connect(sys.argv[1]); print(db.execute("SELECT COUNT(*) FROM ingestion_runs").fetchone()[0]); db.close()',
        dbPath,
      ],
      { encoding: 'utf8', timeout: 10000, windowsHide: true },
    );
    assert.equal(runCountProc.status, 0, runCountProc.stderr);
    assert.equal(Number(runCountProc.stdout.trim()), 2);
  });
});

test('T1-8.5 FA-8: risklab Python quant core passes deterministic checks on synthetic series', async (t) => {
  const pyMods = hasPythonModules(['numpy', 'pandas', 'scipy', 'sklearn']);
  if (!pyMods.available) {
    t.skip(`Python scientific modules unavailable (${pyMods.missing.join(', ')}); skipping risklab quant core`);
    return;
  }
  const script = `
import json, sys
sys.path.insert(0, "analysis/src")
import numpy as np, pandas as pd
from risklab.risk import risk_forecasts, block_bootstrap
from risklab.terminal_models import tail_metrics
rng = np.random.default_rng(7)
rets = pd.Series(rng.normal(0.0, 0.01, 300), index=pd.bdate_range("2025-01-01", periods=300))
fc = risk_forecasts(rets, confidence=0.99, window=252)
assert (fc["training_end"] < fc["date"]).all()
b1 = block_bootstrap(rets, horizon=10, simulations=200, block=5, confidence=0.95, seed=11)
b2 = block_bootstrap(rets, horizon=10, simulations=200, block=5, confidence=0.95, seed=11)
assert b1 == b2 and b1["es"] >= b1["var"]
tm = tail_metrics(rets.to_numpy())
assert tm["student_es"] >= tm["student"]
print(json.dumps({"ok": True}))
`;
  const proc = spawnSync(pyMods.python, ['-c', script], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 30000,
    windowsHide: true,
  });
  assert.equal(proc.status, 0, proc.stderr);
  assert.equal(JSON.parse(proc.stdout.trim()).ok, true);
});
