import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import {
  REPO_ROOT,
  allocateFreePort,
  hasJavaToolchain,
  hasPythonModules,
  killChildProcess,
  mockBcbFetch,
  readJson,
  resolveNode,
  resolvePython,
  startIsolatedWorkerServer,
  startMockJavaServer,
  waitForHttpOk,
  withTempDir,
} from './helpers.mjs';

test('T3-1 FA-4: Combined cross-filter + month-5 replay + 60% hedge + costBridge waterfall', async () => {
  const { slice, orders, costBridge } = await import('../../frontend/src/data.mjs');
  const data = await readJson('web/purchase-research.json');

  const filter = { currency: 'USD', country: 'Japão', category: 'Sensores' };
  const s = slice(data, 5, filter);
  const ord = orders(data, 5, filter);
  assert.equal(ord.length, s.cumOrders);
  assert.ok(ord.every((o) => o.orderDate <= '2026-05-31'));

  const hedgeRatioPct = 60;
  const fxSaved = Math.round(s.fxEffect * (hedgeRatioPct / 100) * 0.85);
  const adjFx = s.fxEffect - fxSaved;
  const bars = costBridge({
    budget: s.cumBudget,
    fx: adjFx,
    volume: s.volEffect,
    price: s.priceEffect,
    mix: s.mixEffect,
  });
  const expectedAdjBilled = s.cumBudget + adjFx + s.volEffect + s.priceEffect + s.mixEffect;
  assert.ok(Math.abs(bars.at(-1).Delta - expectedAdjBilled) < 1e-7);
});

test('T3-2 FA-4/FA-5: Country matrix cell + supplier cross-filter reconcile across orders and suppliers', async () => {
  const { slice, orders, suppliers } = await import('../../frontend/src/data.mjs');
  const data = await readJson('web/purchase-research.json');

  const chinaOrders = orders(data, 10, { country: 'China' });
  assert.ok(chinaOrders.length > 0);
  const chosenCurrency = chinaOrders[0].currency;
  const cellOrders = orders(data, 10, { country: 'China', currency: chosenCurrency });
  assert.ok(cellOrders.length > 0);

  const chosenSupplier = cellOrders[0].supplier;
  const filter = { country: 'China', currency: chosenCurrency, supplier: chosenSupplier };
  const s = slice(data, 10, filter);
  const finalOrders = orders(data, 10, filter);
  const finalSuppliers = suppliers(data, 10, filter);

  assert.ok(finalSuppliers.every((sup) => sup.country === 'China'));
  assert.equal(finalOrders.length, s.cumOrders);
  assert.ok(
    finalOrders.every(
      (o) =>
        o.country === 'China' && o.currency === chosenCurrency && o.supplier === chosenSupplier,
    ),
  );
  const sumOrders = finalOrders.reduce((acc, o) => acc + o.billedBrl, 0);
  assert.ok(Math.abs(s.cumBilled - sumOrders) < 0.01);
});

test('T3-3 FA-2/FA-6/FA-7: Worker /api/market live update flows consistently into Analytics, Data Explorer, Editorial, and Cash Lab', async () => {
  const { analyticsMarket } = await import('../../web/analytics-market.mjs');
  const { auditMarket } = await import('../../web/data-quality.mjs');
  const { editorialState } = await import('../../design/editorial-model.mjs');
  const { simulateCash } = await import('../../web/cash-bootstrap.mjs');
  const demo = await readJson('web/trade-demo.json');

  const bcbMock = mockBcbFetch('updated');
  const srv = await startIsolatedWorkerServer();
  try {
    const res = await fetch(`${srv.url}/api/market`);
    assert.equal(res.status, 200);
    const market = await res.json();
    assert.equal(market.status, 'updated');
    assert.equal(market.currencies.USD.points.at(-1).date, '2026-10-30');

    const now = new Date('2026-10-30T18:00:00Z');
    const aMarket = analyticsMarket(market, now);
    const dAudit = auditMarket(market, { start: aMarket.source.firstPriceDate, end: '2026-10-30' });
    assert.equal(aMarket.source.retrievedAt, market.checkedAt);
    assert.equal(dAudit.checkedAt, market.checkedAt);
    assert.equal(dAudit.rows.length, aMarket.rows.length);
    assert.equal(aMarket.rows.at(-1).date, '2026-10-30');

    const latestRates = Object.fromEntries(
      ['USD', 'EUR', 'GBP'].map((c) => [c, market.currencies[c].points.at(-1).value]),
    );
    const input = {
      operations: demo.operations,
      receipts: demo.receipts,
      asOf: demo.asOf,
      openingCashBrl: demo.openingCashBrl,
      rates: latestRates,
      horizon: 90,
    };
    const ed = editorialState(input, 0.1);
    const cash = simulateCash({
      input,
      rows: aMarket.rows.filter((r) => r.date >= '2026-01-01'),
      paths: 200,
      seed: 2026,
      coverage: 50,
      premiumBps: 50,
    });
    assert.ok(ed.fundingCents > 0);
    assert.equal(cash.band.length, 91);
  } finally {
    await srv.close();
    bcbMock.restore();
  }
});

test('T3-4 FA-4/FA-8: Python SQLite -> JSON -> purchase-engine.mjs -> React data.mjs cross-layer parity', async () => {
  const python = resolvePython();
  assert.ok(python, 'Python 3.12 runtime must be available');
  const { slice } = await import('../../frontend/src/data.mjs');
  const { shapleyPurchases } = await import('../../web/purchase-engine.mjs');

  await withTempDir(async (dir) => {
    const outJson = path.join(dir, 'purchases.json');
    const dbPath = path.join(dir, 'purchases.sqlite');
    const proc = spawnSync(
      python,
      ['analysis/scripts/purchase_pipeline.py', '--output', outJson, '--database', dbPath],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 20000, windowsHide: true },
    );
    assert.equal(proc.status, 0, proc.stderr);

    const sqlQuery = spawnSync(
      python,
      [
        '-c',
        'import json, sqlite3, sys; db=sqlite3.connect(sys.argv[1]); tot=db.execute("SELECT ROUND(SUM(budget_brl),2), ROUND(SUM(actual_brl),2) FROM fact_purchase").fetchone(); countries=dict(db.execute("SELECT country, ROUND(SUM(actual_brl),2) FROM fact_purchase GROUP BY country").fetchall()); db.close(); print(json.dumps({"budget":tot[0],"actual":tot[1],"countries":countries}))',
        dbPath,
      ],
      { encoding: 'utf8', timeout: 10000, windowsHide: true },
    );
    assert.equal(sqlQuery.status, 0, sqlQuery.stderr);
    const sqlTotals = JSON.parse(sqlQuery.stdout.trim());

    const data = JSON.parse(await fs.readFile(outJson, 'utf8'));
    const jsShapley = shapleyPurchases(data.rows);
    const reactSlice = slice(data, 10, {});

    assert.ok(Math.abs(sqlTotals.budget - data.run.budgetBrl) < 0.01);
    assert.ok(Math.abs(sqlTotals.actual - data.run.actualBrl) < 0.01);
    assert.ok(Math.abs(jsShapley.actual - sqlTotals.actual) < 0.01);
    assert.ok(Math.abs(reactSlice.cumBilled - sqlTotals.actual) < 0.01);

    for (const country of data.countries) {
      const cSlice = slice(data, 10, { country });
      assert.ok(
        Math.abs(cSlice.cumBilled - sqlTotals.countries[country]) < 0.01,
        `Country ${country} mismatch`,
      );
    }
  });
});

test('T3-5 FA-3/FA-5/FA-8: NDF carry illustration cross-layer parity across JS, Python, and Java', async (t) => {
  const report = await readJson('web/terminal-quant-report.json');
  const spot = report.currencies.USD.spot;
  const cdi = 0.1125;
  const sofr = 0.0485;
  const jsUnrounded = (spot * (1 + cdi) ** (63 / 252)) / (1 + (sofr * 90) / 360);
  const jsRounded = Number(jsUnrounded.toFixed(4));
  assert.ok(Number.isFinite(jsRounded) && jsRounded > spot);

  const pyMods = hasPythonModules(['numpy', 'scipy']);
  if (pyMods.available) {
    const pyProc = spawnSync(
      pyMods.python,
      [
        '-c',
        `import sys; sys.path.insert(0,"analysis/src"); from risklab.terminal_models import forward_illustration; print(forward_illustration(${spot}, ${cdi}, ${sofr}, 63, 90))`,
      ],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 30000, windowsHide: true },
    );
    assert.equal(pyProc.status, 0, pyProc.stderr);
    const pyVal = Number(pyProc.stdout.trim());
    assert.ok(Math.abs(pyVal - jsUnrounded) < 1e-10);
    assert.equal(Number(pyVal.toFixed(4)), jsRounded);
  } else {
    t.diagnostic('Python scientific stack unavailable; Python forward_illustration subprocess skipped');
  }

  const javaToolchain = hasJavaToolchain();
  if (javaToolchain.available) {
    await withTempDir(async (dir) => {
      const c = spawnSync(
        'javac',
        ['-d', dir, path.resolve(REPO_ROOT, 'java-risk/src/risklab/ForwardIllustration.java')],
        { encoding: 'utf8', timeout: 15000, windowsHide: true },
      );
      assert.equal(c.status, 0, c.stderr);
      const r = spawnSync(
        'java',
        ['-cp', dir, 'risklab.ForwardIllustration', String(spot), String(cdi), String(sofr), '63', '90'],
        { encoding: 'utf8', timeout: 10000, windowsHide: true },
      );
      assert.equal(r.status, 0, r.stderr);
      const javaVal = Number(r.stdout.trim());
      assert.ok(Math.abs(javaVal - jsUnrounded) < 1e-9);
    });
  } else {
    t.diagnostic('JDK 17 unavailable; Java ForwardIllustration subprocess skipped');
  }
});

test('T3-6 FA-3/FA-7: Worker /api/java/price + trade-engine priceOperation + verifyJavaPrice across all open operations', async () => {
  const { priceOperation } = await import('../../web/trade-engine.mjs');
  const { verifyJavaPrice } = await import('../../web/java-pricing.mjs');
  const demo = await readJson('web/trade-demo.json');
  const rates = { USD: 5.342, EUR: 5.9515, GBP: 7.1059 };
  const shocks = { USD: 0.1, EUR: 0.05, GBP: -0.05 };

  const javaSrv = await startMockJavaServer();
  const bcbMock = mockBcbFetch('updated', {
    onExternalFetch: async (url, init, originalFetch) => {
      if (url.startsWith('https://mock-java.onrender.com/')) {
        return originalFetch(url.replace('https://mock-java.onrender.com', javaSrv.url), init);
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
  });
  const srv = await startIsolatedWorkerServer({
    JAVA_RISK_ORIGIN: 'https://mock-java.onrender.com',
  });

  try {
    const openOps = demo.operations.filter((o) => o.status !== 'paid');
    assert.ok(openOps.length >= 6);
    for (const op of openOps) {
      const row = priceOperation(op, rates, shocks);
      const shock = shocks[op.currency];
      const verified = await verifyJavaPrice(row, shock, (rel, init) =>
        fetch(`${srv.url}${rel}`, init),
      );
      assert.equal(verified.engine, 'java-bigdecimal');
      assert.equal(Math.round(verified.baseline * 100), row.baselineCents);
      assert.equal(Math.round(verified.stressed * 100), row.scenarioCents);
      assert.equal(Math.round(verified.impact * 100), row.shockImpactCents);
    }
  } finally {
    await srv.close();
    bcbMock.restore();
    await javaSrv.close();
  }
});

test('T3-7 FA-6: Editorial shock + hedge hypothesis table + Cash Lab paired bootstrap coupling', async () => {
  const { editorialState } = await import('../../design/editorial-model.mjs');
  const { simulateCash } = await import('../../web/cash-bootstrap.mjs');
  const { analyticsMarket } = await import('../../web/analytics-market.mjs');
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
  const ed = editorialState(input, 0.2);
  const rows = market.rows.filter((r) => r.date >= '2026-01-01');

  const cash0 = simulateCash({ input, rows, paths: 200, seed: 2026, coverage: 0, premiumBps: 0 });
  const cash50 = simulateCash({ input, rows, paths: 200, seed: 2026, coverage: 50, premiumBps: 0 });
  const cash100 = simulateCash({ input, rows, paths: 200, seed: 2026, coverage: 100, premiumBps: 0 });

  const spread = (sim) => sim.band.at(-1).p95 - sim.band.at(-1).p05;
  assert.ok(spread(cash0) > spread(cash50));
  assert.ok(spread(cash100) < 1e-6);

  // At 100% cover & 0 bps premium, Cash Lab final balance matches Editorial 0% shock unhedged->spot cost
  const edBaseAtSpot = editorialState(
    {
      ...input,
      operations: input.operations.map((o) => ({
        ...o,
        hedgePercent: 100,
        hedgeRate: rates[o.currency],
      })),
    },
    0,
  );
  assert.ok(Math.abs(cash100.band.at(-1).median - edBaseAtSpot.analysis.closingCashCents / 100) < 1);
  assert.equal(ed.hedges[2].analysis.shockImpactCents, 0);
});

test('T3-8 FA-7: Portfolio CSV import -> daily rebalance -> empirical stress -> HTML/JSON/CSV exports', async () => {
  const { parsePriceCsv, analyzePortfolio, portfolioStress } = await import(
    '../../web/portfolio-analytics.mjs'
  );
  const { analyticsReport, analyticsJson, analyticsCsv } = await import(
    '../../web/analytics-report.mjs'
  );

  const lines = ['date,ASSET_A,ASSET_B,ASSET_C'];
  let pA = 100;
  let pB = 200;
  let pC = 50;
  for (let i = 0; i < 152; i++) {
    const d = new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10);
    if (i === 40 || i === 80) {
      lines.push(`${d},${pA.toFixed(4)},,${pC.toFixed(4)}`);
      continue;
    }
    pA *= 1 + 0.002 * Math.sin(i);
    pB *= 1 + 0.0015 * Math.cos(i);
    pC *= 1 - 0.001 * Math.sin(i * 0.5);
    lines.push(`${d},${pA.toFixed(4)},${pB.toFixed(4)},${pC.toFixed(4)}`);
  }

  const parsed = parsePriceCsv(lines.join('\n'));
  assert.equal(parsed.quality.excludedRows, 2);
  assert.equal(parsed.rows.length, 149);

  const result = analyzePortfolio({
    ...parsed,
    weights: [0.4, 0.3, 0.3],
    window: 60,
    confidence: 0.95,
    capital: 10000,
    feeBps: 5,
    policy: 'daily',
    benchmarkIndex: -1,
  });
  const stress = portfolioStress(result, result.empiricalWorst.shocks);
  const html = analyticsReport(result, stress);
  const json = JSON.parse(analyticsJson(result, stress));
  const csvLines = analyticsCsv(result).split('\r\n');

  assert.equal(csvLines.length, result.evaluation.length + 1);
  assert.equal(json.input.rows.length, parsed.rows.length);
  assert.match(html, /ASSET_A/);
});

test('T3-9 FA-1/FA-9: Artifact validation + spawned render-server serves terminal, editorial, analytics, and /api/market', async () => {
  const valProc = spawnSync(resolveNode(), ['scripts/validate-artifact.mjs'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 15000,
    windowsHide: true,
  });
  assert.equal(valProc.status, 0, valProc.stderr);

  await withTempDir(async (dir) => {
    const preloadPath = path.join(dir, 'offline-preload.mjs');
    await fs.writeFile(
      preloadPath,
      `const orig = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const u = typeof input === 'string' ? input : input?.url || String(input);
  if (u.startsWith('https://api.bcb.gov.br/')) throw new Error('Offline E2E preload blocked BCB');
  return orig(input, init);
};
`,
    );

    const port = await allocateFreePort();
    const child = spawn(
      resolveNode(),
      ['--import', pathToFileURL(preloadPath).href, 'scripts/render-server.mjs'],
      {
        cwd: REPO_ROOT,
        env: { ...process.env, PORT: String(port) },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );
    try {
      await waitForHttpOk(`http://127.0.0.1:${port}/healthz`);
      for (const route of ['/terminal.html', '/editorial.html', '/analytics.html']) {
        const res = await fetch(`http://127.0.0.1:${port}${route}`);
        assert.equal(res.status, 200, route);
        assert.match(res.headers.get('content-type') || '', /text\/html/);
      }
      const marketRes = await fetch(`http://127.0.0.1:${port}/api/market`);
      assert.equal(marketRes.status, 200);
      const market = await marketRes.json();
      assert.equal(market.status, 'snapshot');
    } finally {
      await killChildProcess(child);
    }
  });
});
