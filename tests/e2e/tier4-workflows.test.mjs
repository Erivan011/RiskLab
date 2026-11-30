import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import {
  REPO_ROOT,
  allocateFreePort,
  compileAndStartJavaServer,
  hasJavaToolchain,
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

test('T4-1 Workload: Full HTTP server cold boot and multi-app navigation across all HTML and referenced assets', async () => {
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
      const base = `http://127.0.0.1:${port}`;
      const hz = await waitForHttpOk(`${base}/healthz`);
      assert.equal(hz.status, 200);

      const htmlRoutes = [
        '/',
        '/index.html',
        '/terminal.html',
        '/editorial.html',
        '/analytics.html',
        '/data-explorer.html',
        '/operations.html',
        '/bi.html',
        '/performance.html',
        '/research.html',
      ];
      const discoveredRefs = new Set();

      for (const route of htmlRoutes) {
        const res = await fetch(`${base}${route}`);
        assert.equal(res.status, 200, route);
        assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
        assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
        const html = await res.text();
        for (const match of html.matchAll(/(?:src|href)=["']([^"'>]+)["']/g)) {
          const rawRef = match[1];
          if (/^(https?:|data:|#|mailto:)/i.test(rawRef)) continue;
          const cleaned = rawRef.split('#')[0].split('?')[0];
          const normalized = cleaned.startsWith('/')
            ? cleaned
            : cleaned === './'
              ? '/'
              : '/' + cleaned.replace(/^\.\//, '');
          discoveredRefs.add(normalized);
        }
      }

      assert.ok(discoveredRefs.size >= 15, `Expected >=15 referenced assets, got ${discoveredRefs.size}`);
      for (const assetRoute of discoveredRefs) {
        const res = await fetch(`${base}${assetRoute}`);
        assert.equal(res.status, 200, `Referenced asset failed: ${assetRoute}`);
        assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      }

      const pngRes = await fetch(`${base}/editorial-share.png`);
      assert.equal(pngRes.status, 200);
      assert.equal(pngRes.headers.get('content-type'), 'image/png');
      const pngBytes = Buffer.from(await pngRes.arrayBuffer());
      assert.equal(pngBytes.readUInt32BE(16), 1200);
      assert.equal(pngBytes.readUInt32BE(20), 627);
    } finally {
      await killChildProcess(child);
    }
  });
});

test('T4-2 Workload: Offline / failing BCB upstream resilience, cache coalescing, and downstream consumers', async () => {
  const { analyticsMarket } = await import('../../web/analytics-market.mjs');
  const { auditMarket } = await import('../../web/data-quality.mjs');
  const { simulateCash } = await import('../../web/cash-bootstrap.mjs');
  const demo = await readJson('web/trade-demo.json');

  // Phase 1: Complete 502 outage + 5 concurrent requests coalesce to 1 upstream batch
  const mockOutage = mockBcbFetch('502');
  const srv1 = await startIsolatedWorkerServer();
  let snapshotPayload;
  try {
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => fetch(`${srv1.url}/api/market`)),
    );
    for (const r of responses) assert.equal(r.status, 200);
    const payloads = await Promise.all(responses.map((r) => r.json()));
    snapshotPayload = payloads[0];
    assert.equal(mockOutage.calls.length, 3, '5 concurrent requests must coalesce to 3 BCB series calls');
    assert.equal(snapshotPayload.status, 'snapshot');
    for (const sym of ['USD', 'EUR', 'GBP']) {
      assert.equal(snapshotPayload.currencies[sym].status, 'snapshot');
      assert.ok(snapshotPayload.currencies[sym].points.length >= 500);
    }
  } finally {
    await srv1.close();
    mockOutage.restore();
  }

  // Phase 2: Partial BCB outage (USD/GBP 200, EUR 502)
  const mockPartial = mockBcbFetch('partial');
  const srv2 = await startIsolatedWorkerServer();
  let partialPayload;
  try {
    const res = await fetch(`${srv2.url}/api/market`);
    assert.equal(res.status, 200);
    partialPayload = await res.json();
    assert.equal(partialPayload.status, 'partial');
    assert.equal(partialPayload.currencies.USD.status, 'updated');
    assert.equal(partialPayload.currencies.EUR.status, 'snapshot');
    assert.equal(partialPayload.currencies.GBP.status, 'updated');
  } finally {
    await srv2.close();
    mockPartial.restore();
  }

  // Feed both payloads into downstream analytics, data explorer, and cash lab
  for (const market of [snapshotPayload, partialPayload]) {
    const now = new Date('2026-10-30T18:00:00Z');
    const aMarket = analyticsMarket(market, now);
    const audited = auditMarket(market);
    assert.ok(aMarket.rows.length > 500);
    assert.ok(audited.rows.length > 150);

    const rates = Object.fromEntries(
      ['USD', 'EUR', 'GBP'].map((c) => [c, market.currencies[c].points.at(-1).value]),
    );
    const sim = simulateCash({
      input: {
        operations: demo.operations,
        receipts: demo.receipts,
        asOf: demo.asOf,
        openingCashBrl: demo.openingCashBrl,
        rates,
        horizon: 90,
      },
      rows: aMarket.rows.filter((r) => r.date >= '2026-01-01'),
      paths: 300,
      seed: 2026,
      coverage: 50,
      premiumBps: 50,
    });
    assert.ok(Number.isFinite(sim.funding95));
    assert.ok(sim.band.every((b) => Number.isFinite(b.median)));
  }
});

test('T4-3 Workload: End-to-end procurement cost-variance investigation and audit trail', async () => {
  const python = resolvePython();
  assert.ok(python, 'Python 3.12 runtime must be available');
  const { slice, orders, suppliers, costBridge } = await import('../../frontend/src/data.mjs');
  const { shapleyPurchases } = await import('../../web/purchase-engine.mjs');

  await withTempDir(async (dir) => {
    const outJson = path.join(dir, 'purchases.json');
    const dbPath = path.join(dir, 'purchases.sqlite');

    // 1. Run purchase_pipeline.py twice to verify idempotency
    const r1 = spawnSync(
      python,
      ['analysis/scripts/purchase_pipeline.py', '--output', outJson, '--database', dbPath],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 20000, windowsHide: true },
    );
    assert.equal(r1.status, 0, r1.stderr);
    const r2 = spawnSync(
      python,
      ['analysis/scripts/purchase_pipeline.py', '--output', outJson, '--database', dbPath],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 20000, windowsHide: true },
    );
    assert.equal(r2.status, 0, r2.stderr);
    const summary2 = JSON.parse(r2.stdout.trim());
    assert.equal(summary2.changedRows, 0);
    assert.equal(summary2.unchangedRows, 800);

    const data = JSON.parse(await fs.readFile(outJson, 'utf8'));
    assert.ok(data.run.queryPlan.some((l) => l.includes('idx_purchase_supplier_currency_order')));

    // 2. Replay months 1..10 for South Korea / Han River
    const scope = { country: 'Coreia do Sul', supplier: 'Han River' };
    let prevOrders = 0;
    for (let m = 1; m <= 10; m++) {
      const s = slice(data, m, scope);
      assert.ok(s.cumOrders >= prevOrders);
      prevOrders = s.cumOrders;
      if (m === 1) {
        for (const o of orders(data, m, scope)) {
          const raw = data.rows.find((r) => r.id === o.poId);
          if (!raw.deliveryDate || raw.deliveryDate > '2026-01-31') {
            assert.ok(!o.status.startsWith('DELIVERED'));
          }
        }
      }
    }

    // 3. Inspect month-10 aggregate and individual order drill-down + 80% hedge
    const m10Slice = slice(data, 10, scope);
    const m10Orders = orders(data, 10, scope);
    const m10Suppliers = suppliers(data, 10, scope);
    assert.equal(m10Suppliers.length, 1);
    assert.equal(m10Orders.length, m10Slice.cumOrders);
    assert.ok(
      Math.abs(
        m10Slice.cumBudget +
          m10Slice.fxEffect +
          m10Slice.priceEffect +
          m10Slice.volEffect +
          m10Slice.mixEffect -
          m10Slice.cumBilled,
      ) < 1e-7,
    );

    const firstOrder = m10Orders[0];
    assert.equal(firstOrder.sha256, data.run.sha256);
    const rawOrder = data.rows.find((r) => r.id === firstOrder.poId);
    const poShapley = shapleyPurchases([rawOrder]);
    assert.ok(
      Math.abs(
        firstOrder.budgetBrl +
          firstOrder.shapleyFxBrl +
          firstOrder.shapleyPriceBrl +
          firstOrder.shapleyVolBrl +
          poShapley.effects.mix +
          poShapley.rounding -
          firstOrder.billedBrl,
      ) < 0.01,
    );

    const fxSaved = Math.round(m10Slice.fxEffect * 0.8 * 0.85);
    const bars = costBridge({
      budget: m10Slice.cumBudget,
      fx: m10Slice.fxEffect - fxSaved,
      volume: m10Slice.volEffect,
      price: m10Slice.priceEffect,
      mix: m10Slice.mixEffect,
    });
    assert.ok(Math.abs(bars.at(-1).Delta - (m10Slice.cumBilled - fxSaved)) < 1e-7);
  });
});

test('T4-4 Workload: Treasury 90-day USD shock sweep + 1000-path bootstrap Cash Lab', async () => {
  const { editorialState } = await import('../../design/editorial-model.mjs');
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

  const states = [0, 0.05, 0.1, 0.2].map((shock) => editorialState(input, shock));
  for (let i = 1; i < states.length; i++) {
    assert.ok(states[i].analysis.shockImpactCents >= states[i - 1].analysis.shockImpactCents);
    assert.ok(states[i].fundingCents >= states[i - 1].fundingCents);
  }
  const severeFullHedge = states[3].hedges.find((h) => h.coverage === 100);
  assert.equal(severeFullHedge.analysis.shockImpactCents, 0);
  assert.ok(severeFullHedge.fundingCents > 0);

  const rows = market.rows.filter((r) => r.date >= '2026-01-01');
  const sims = [0, 50, 100].map((coverage) =>
    simulateCash({ input, rows, paths: 1000, seed: 2026, coverage, premiumBps: 50 }),
  );
  for (const sim of sims) {
    assert.equal(sim.paths, 1000);
    assert.equal(sim.traces.length, 24);
    assert.equal(sim.band.length, 91);
    for (const day of sim.band) {
      assert.ok(day.p05 <= day.median && day.median <= day.p95);
    }
  }
  assert.equal(sims[0].premium, 0);
  assert.ok(sims[2].premium > sims[1].premium);
});

test('T4-5 Workload: Portfolio VaR backtest (daily vs buyhold), empirical stress test, and coherent exports', async () => {
  const { analyzePortfolio, portfolioStress } = await import('../../web/portfolio-analytics.mjs');
  const { analyticsReport, analyticsJson, analyticsCsv } = await import(
    '../../web/analytics-report.mjs'
  );

  const html = await fs.readFile(path.resolve(REPO_ROOT, 'web/analytics.html'), 'utf8');
  const match = html.match(/<script id="analytics-dataset" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(match);
  const dataset = JSON.parse(match[1]);

  const common = {
    ...dataset,
    weights: [0.5, 0.3, 0.2],
    window: 252,
    confidence: 0.99,
    capital: 10000,
    benchmarkIndex: -1,
    startDate: '2026-01-01',
    endDate: '2026-10-28',
  };
  const daily = analyzePortfolio({ ...common, policy: 'daily', feeBps: 5 });
  const buyhold = analyzePortfolio({ ...common, policy: 'buyhold', feeBps: 0 });

  assert.ok(daily.observations >= 200);
  assert.ok(daily.totalFees > 0);
  assert.equal(buyhold.totalFees, 0);
  for (const ev of daily.evaluation) {
    assert.ok(ev.trainingEnd < ev.date);
  }

  const uniformStress = portfolioStress(daily, [-0.1, -0.1, -0.1]);
  const empiricalStress = portfolioStress(daily, daily.empiricalWorst.shocks);
  assert.ok(Math.abs(uniformStress.returnRate - -0.1) < 1e-12);
  assert.ok(empiricalStress.pnl < 0);

  const reportHtml = analyticsReport(daily, empiricalStress);
  const reportJson = JSON.parse(analyticsJson(daily, empiricalStress));
  const reportCsvLines = analyticsCsv(daily).split('\r\n');

  assert.match(reportHtml, new RegExp(`${daily.startDate}.*${daily.endDate}`));
  assert.equal(reportJson.coverage.kupiecPValue, daily.coverage.kupiecPValue);
  assert.equal(reportCsvLines.length, daily.observations + 1);
});

test('T4-6 Workload: Cross-layer Java BigDecimal pricing parity and security hardening workflow', async () => {
  const { priceOperation } = await import('../../web/trade-engine.mjs');
  const { verifyJavaPrice } = await import('../../web/java-pricing.mjs');
  const demo = await readJson('web/trade-demo.json');
  const rates = { USD: 5.342, EUR: 5.9515, GBP: 7.1059 };
  const shocks = { USD: 0.12, EUR: 0.05, GBP: -0.04 };

  const toolchain = hasJavaToolchain();
  await withTempDir(async (dir) => {
    const javaSrv = toolchain.available
      ? await compileAndStartJavaServer(dir)
      : await startMockJavaServer();
    const bcbMock = mockBcbFetch('updated', {
      onExternalFetch: async (url, init, originalFetch) => {
        if (url.startsWith('https://mock-java.onrender.com/')) {
          return originalFetch(url.replace('https://mock-java.onrender.com', javaSrv.url), init);
        }
        throw new Error(`Unexpected URL: ${url}`);
      },
    });
    const workerSrv = await startIsolatedWorkerServer({
      JAVA_RISK_ORIGIN: 'https://mock-java.onrender.com',
    });

    try {
      const health = await fetch(`${javaSrv.url}/health`);
      assert.equal(health.status, 200);
      assert.deepEqual(await health.json(), { status: 'ok', engine: 'java-bigdecimal' });

      // Full portfolio pricing parity via worker /api/java/price -> Java /api/price
      for (const op of demo.operations.filter((o) => o.status !== 'paid')) {
        const jsRow = priceOperation(op, rates, shocks);
        const res = await verifyJavaPrice(jsRow, shocks[op.currency], (rel, init) =>
          fetch(`${workerSrv.url}${rel}`, init),
        );
        assert.equal(res.engine, 'java-bigdecimal');
        assert.equal(Math.round(res.baseline * 100), jsRow.baselineCents);
        assert.equal(Math.round(res.stressed * 100), jsRow.scenarioCents);
        assert.equal(Math.round(res.impact * 100), jsRow.shockImpactCents);
      }

      // Security hardening checks across worker & Java server
      const badMethod = await fetch(`${workerSrv.url}/api/java/price`, { method: 'GET' });
      assert.equal(badMethod.status, 405);

      const oversized = await fetch(`${workerSrv.url}/api/java/price`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'currency=USD&amount=' + '1'.repeat(4100),
      });
      assert.equal(oversized.status, 413);

      const badCt = await fetch(`${javaSrv.url}/api/price`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      assert.equal(badCt.status, 415);

      const badPayload = await fetch(`${workerSrv.url}/api/java/price`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'currency=JPY&amount=1000&referenceRate=5&fixedFraction=0&fixedRate=5&localCost=0&shock=0.1',
      });
      assert.equal(badPayload.status, 400);
    } finally {
      await workerSrv.close();
      bcbMock.restore();
      await javaSrv.close();
    }
  });
});
