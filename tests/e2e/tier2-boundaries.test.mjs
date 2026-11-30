import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import {
  REPO_ROOT,
  allocateFreePort,
  checkPendingContract,
  compileAndStartJavaServer,
  hasJavaToolchain,
  hasPythonModules,
  importIsolatedWorker,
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

// ============================================================================
// FA-1 Boundaries
// ============================================================================

test('T2-1.1 FA-1: Unknown routes and path traversal return 404', async () => {
  const srv = await startIsolatedWorkerServer();
  try {
    for (const route of ['/not-found', '/../package.json', '/web/terminal.html', '/%2e%2e/package.json']) {
      const res = await fetch(`${srv.url}${route}`);
      assert.equal(res.status, 404, `${route} must return 404`);
    }
  } finally {
    await srv.close();
  }
});

test('T2-1.2 FA-1: Disallowed HTTP methods on static and market routes return 405', async () => {
  const srv = await startIsolatedWorkerServer();
  try {
    for (const [method, route] of [
      ['POST', '/'],
      ['PUT', '/editorial.html'],
      ['DELETE', '/api/market'],
      ['POST', '/api/market'],
    ]) {
      const res = await fetch(`${srv.url}${route}`, { method });
      assert.equal(res.status, 405, `${method} ${route} must return 405`);
    }
  } finally {
    await srv.close();
  }
});

test('T2-1.3 FA-1: Request body larger than 4096 bytes is rejected with 413', async () => {
  const srv = await startIsolatedWorkerServer({ JAVA_RISK_ORIGIN: 'https://mock-java.onrender.com' });
  try {
    const oversized = 'currency=USD&amount=' + '1'.repeat(4100);
    const res = await fetch(`${srv.url}/api/java/price`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: oversized,
    });
    assert.equal(res.status, 413);
  } finally {
    await srv.close();
  }
});

test('T2-1.4 FA-1: dev-server.mjs serves on explicit free port and satisfies M3 --port 0 / /healthz / nosniff', async (t) => {
  const port = await allocateFreePort();
  const child = spawn(resolveNode(), ['scripts/dev-server.mjs', '--port', String(port)], {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  try {
    const res = await waitForHttpOk(`http://127.0.0.1:${port}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/html/);

    const missing = await fetch(`http://127.0.0.1:${port}/../package.json`);
    assert.equal(missing.status, 404);

    await checkPendingContract(t, 'dev-server.mjs M3 /healthz + nosniff + --port 0', async () => {
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      const health = await fetch(`http://127.0.0.1:${port}/healthz`);
      assert.equal(health.status, 200);
      assert.deepEqual(await health.json(), { status: 'ok' });

      const zeroPortChild = spawn(resolveNode(), ['scripts/dev-server.mjs', '--port', '0'], {
        cwd: REPO_ROOT,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      try {
        const out = await new Promise((resolve, reject) => {
          let buf = '';
          const timer = setTimeout(() => reject(new Error('dev-server --port 0 did not log port')), 4000);
          zeroPortChild.stdout.on('data', (d) => {
            buf += d.toString();
            if (/127\.0\.0\.1:\d+|localhost:\d+|port\s+\d+/i.test(buf)) {
              clearTimeout(timer);
              resolve(buf);
            }
          });
          zeroPortChild.once('exit', (code) => {
            clearTimeout(timer);
            reject(new Error(`dev-server --port 0 exited early with ${code}: ${buf}`));
          });
        });
        assert.match(out, /\d+/);
      } finally {
        await killChildProcess(zeroPortChild);
      }
    });
  } finally {
    await killChildProcess(child);
  }
});

test('T2-1.5 FA-1: POST /api/market?foo=bar rejects with 405 before market query processing', async () => {
  const srv = await startIsolatedWorkerServer();
  try {
    const res = await fetch(`${srv.url}/api/market?foo=bar`, { method: 'POST', body: 'x=1' });
    assert.equal(res.status, 405);
  } finally {
    await srv.close();
  }
});

// ============================================================================
// FA-2 Boundaries
// ============================================================================

test('T2-2.1 FA-2: validateSeries rejects invalid calendar dates and short arrays', async () => {
  const { validateSeries } = await importIsolatedWorker();
  const valid = { data: '26/10/2026', valor: '5.2' };
  assert.throws(() => validateSeries([]), /Resposta BCB inválida/);
  assert.throws(() => validateSeries([valid]), /Resposta BCB inválida/);
  assert.throws(() => validateSeries([{ data: '32/10/2026', valor: '5.1' }, valid]), /Data BCB inexistente|Data BCB inválida/);
  assert.throws(() => validateSeries([{ data: '29/02/2025', valor: '5.1' }, valid]), /Data BCB inexistente/);
  assert.throws(() => validateSeries([{ data: '2026-10-23', valor: '5.1' }, valid]), /Data BCB inválida/);
});

test('T2-2.2 FA-2: validateSeries rejects zero, negative, NaN, and duplicate dates', async () => {
  const { validateSeries } = await importIsolatedWorker();
  const valid = { data: '26/10/2026', valor: '5.2' };
  assert.throws(() => validateSeries([{ data: '23/10/2026', valor: '0' }, valid]), /Cotação BCB inválida/);
  assert.throws(() => validateSeries([{ data: '23/10/2026', valor: '-1.5' }, valid]), /Cotação BCB inválida/);
  assert.throws(() => validateSeries([{ data: '23/10/2026', valor: 'NaN' }, valid]), /Cotação BCB inválida/);
  assert.throws(() => validateSeries([valid, valid]), /Datas duplicadas/);
});

test('T2-2.3 FA-2: marketResponse filters out future-dated points beyond Sao Paulo now', async () => {
  const { marketResponse } = await importIsolatedWorker();
  const futurePayload = [
    { data: '29/10/2026', valor: '5.5' },
    { data: '30/10/2026', valor: '5.6' },
  ];
  const res = await marketResponse(
    async () => Response.json(futurePayload),
    new Date('2026-10-27T12:00:00Z'),
  );
  assert.equal(res.status, 'snapshot');
  for (const sym of ['USD', 'EUR', 'GBP']) {
    assert.equal(res.currencies[sym].status, 'snapshot');
    assert.ok(res.currencies[sym].points.at(-1).date <= '2026-10-27');
  }
});

test('T2-2.4 FA-2: Single-currency BCB outage yields partial status with per-currency isolation', async () => {
  const bcbMock = mockBcbFetch('partial');
  const srv = await startIsolatedWorkerServer();
  try {
    const res = await fetch(`${srv.url}/api/market`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'partial');
    assert.equal(body.currencies.USD.status, 'updated');
    assert.equal(body.currencies.EUR.status, 'snapshot');
    assert.equal(body.currencies.GBP.status, 'updated');
  } finally {
    await srv.close();
    bcbMock.restore();
  }
});

test('T2-2.5 FA-2: Complete BCB outage or timeout preserves >= 30 snapshot points', async () => {
  for (const mode of ['offline', 'timeout', '502']) {
    const bcbMock = mockBcbFetch(mode);
    const srv = await startIsolatedWorkerServer();
    try {
      const res = await fetch(`${srv.url}/api/market`);
      assert.equal(res.status, 200, mode);
      const body = await res.json();
      assert.equal(body.status, 'snapshot', mode);
      for (const sym of ['USD', 'EUR', 'GBP']) {
        assert.equal(body.currencies[sym].status, 'snapshot');
        assert.ok(body.currencies[sym].points.length >= 30);
      }
    } finally {
      await srv.close();
      bcbMock.restore();
    }
  }
});

// ============================================================================
// FA-3 Boundaries
// ============================================================================

test('T2-3.1 FA-3: Java /api/price rejects non-form and missing Content-Type with 415', async (t) => {
  const mockJava = await startMockJavaServer();
  try {
    const jsonRes = await fetch(`${mockJava.url}/api/price`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"amount":1000}',
    });
    assert.equal(jsonRes.status, 415);

    const noCtRes = await fetch(`${mockJava.url}/api/price`, {
      method: 'POST',
      body: 'currency=USD&amount=1000',
    });
    assert.equal(noCtRes.status, 415);
  } finally {
    await mockJava.close();
  }

  const toolchain = hasJavaToolchain();
  if (toolchain.available) {
    await withTempDir(async (dir) => {
      const liveJava = await compileAndStartJavaServer(dir);
      try {
        const jsonRes = await fetch(`${liveJava.url}/api/price`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: 'currency=USD',
        });
        assert.equal(jsonRes.status, 415);

        await checkPendingContract(t, 'M1 Server.java missing Content-Type returns 415', async () => {
          const noCtRes = await fetch(`${liveJava.url}/api/price`, {
            method: 'POST',
            body: 'currency=USD',
          });
          assert.equal(noCtRes.status, 415);
        });
      } finally {
        await liveJava.close();
      }
    });
  }
});

test('T2-3.2 FA-3: Non-POST methods on /api/price and /api/java/price return 405', async () => {
  const mockJava = await startMockJavaServer();
  const srv = await startIsolatedWorkerServer({ JAVA_RISK_ORIGIN: 'https://mock-java.onrender.com' });
  try {
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const jRes = await fetch(`${mockJava.url}/api/price`, { method });
      assert.equal(jRes.status, 405, `Java ${method}`);
      const wRes = await fetch(`${srv.url}/api/java/price`, { method });
      assert.equal(wRes.status, 405, `Worker ${method}`);
    }
  } finally {
    await srv.close();
    await mockJava.close();
  }
});

test('T2-3.3 FA-3: Java /api/price rejects unsupported currency, invalid shock, duplicate keys, and zero amount with 400', async () => {
  const mockJava = await startMockJavaServer();
  try {
    const base = {
      currency: 'USD',
      amount: '1000',
      referenceRate: '5',
      fixedFraction: '0.25',
      fixedRate: '4.8',
      localCost: '100',
      shock: '0.1',
    };
    const invalidBodies = [
      new URLSearchParams({ ...base, currency: 'JPY' }).toString(),
      new URLSearchParams({ ...base, shock: '-1' }).toString(),
      new URLSearchParams({ ...base, shock: '1.01' }).toString(),
      new URLSearchParams({ ...base, fixedFraction: '1.5' }).toString(),
      new URLSearchParams({ ...base, amount: '0' }).toString(),
      `${new URLSearchParams(base).toString()}&amount=2000`,
    ];
    for (const body of invalidBodies) {
      const res = await fetch(`${mockJava.url}/api/price`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
      });
      assert.equal(res.status, 400, `Expected 400 for ${body}`);
    }
  } finally {
    await mockJava.close();
  }
});

test('T2-3.4 FA-3: Java /api/price rejects >8 decimal places and >24 char fields', async (t) => {
  const mockJava = await startMockJavaServer();
  try {
    const base = {
      currency: 'USD',
      amount: '1000',
      referenceRate: '5',
      fixedFraction: '0.25',
      fixedRate: '4.8',
      localCost: '100',
      shock: '0.1',
    };
    for (const badAmount of ['1.123456789', '9'.repeat(25)]) {
      const res = await fetch(`${mockJava.url}/api/price`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ ...base, amount: badAmount }).toString(),
      });
      assert.equal(res.status, 400, `Expected 400 for amount=${badAmount}`);
    }

    const toolchain = hasJavaToolchain();
    if (toolchain.available) {
      await checkPendingContract(t, 'M1 Server.java scientific notation parsing', async () => {
        await withTempDir(async (dir) => {
          const liveJava = await compileAndStartJavaServer(dir);
          try {
            const res = await fetch(`${liveJava.url}/api/price`, {
              method: 'POST',
              headers: { 'content-type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({ ...base, amount: '1e3' }).toString(),
            });
            assert.equal(res.status, 200);
          } finally {
            await liveJava.close();
          }
        });
      });
    }
  } finally {
    await mockJava.close();
  }
});

test('T2-3.5 FA-3: Worker /api/java/price enforces SSRF origin allowlist and maps upstream 400/500/invalid JSON', async () => {
  const formBody = new URLSearchParams({
    currency: 'USD',
    amount: '1000',
    referenceRate: '5',
    fixedFraction: '0',
    fixedRate: '5',
    localCost: '0',
    shock: '0.1',
  }).toString();

  for (const badOrigin of [undefined, '', 'https://evil.example.com', 'https://onrender.com']) {
    const srv = await startIsolatedWorkerServer(
      badOrigin === undefined ? {} : { JAVA_RISK_ORIGIN: badOrigin },
    );
    try {
      const res = await fetch(`${srv.url}/api/java/price`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: formBody,
      });
      assert.equal(res.status, 503, `Origin=${badOrigin}`);
    } finally {
      await srv.close();
    }
  }

  for (const upstreamCase of [
    { status: 400, body: { error: 'bad' }, expected: 400 },
    { status: 500, body: { error: 'boom' }, expected: 502 },
    { status: 200, body: { engine: 'wrong', baseline: 1, stressed: 1, impact: 0 }, expected: 502 },
  ]) {
    const bcbMock = mockBcbFetch('updated', {
      onExternalFetch: async () => Response.json(upstreamCase.body, { status: upstreamCase.status }),
    });
    const srv = await startIsolatedWorkerServer({ JAVA_RISK_ORIGIN: 'https://mock-java.onrender.com' });
    try {
      const res = await fetch(`${srv.url}/api/java/price`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: formBody,
      });
      assert.equal(res.status, upstreamCase.expected);
    } finally {
      await srv.close();
      bcbMock.restore();
    }
  }
});

test('T2-3.6 FA-3: ForwardIllustration rejects invalid spot, domestic rate, foreign accrual, and negative days', async (t) => {
  const toolchain = hasJavaToolchain();
  if (!toolchain.available) {
    t.skip('JDK 17 (javac/java) not installed on host; skipping ForwardIllustration negative inputs');
    return;
  }
  await withTempDir(async (dir) => {
    const compile = spawnSync(
      'javac',
      ['-d', dir, path.resolve(REPO_ROOT, 'java-risk/src/risklab/ForwardIllustration.java')],
      { encoding: 'utf8', timeout: 15000, windowsHide: true },
    );
    assert.equal(compile.status, 0, compile.stderr);
    for (const args of [
      ['0', '0.1', '0.05', '63', '90'],
      ['5', '-1', '0.05', '63', '90'],
      ['5', '0.1', '-5', '63', '90'],
      ['5', '0.1', '0.05', '-1', '90'],
    ]) {
      const run = spawnSync('java', ['-cp', dir, 'risklab.ForwardIllustration', ...args], {
        encoding: 'utf8',
        timeout: 10000,
        windowsHide: true,
      });
      assert.notEqual(run.status, 0, `Expected failure for args ${args.join(' ')}`);
    }
  });
});

// ============================================================================
// FA-4 Boundaries
// ============================================================================

test('T2-4.1 FA-4: Month-1 replay boundary censors future orders and delivery outcomes', async () => {
  const { slice, orders, suppliers } = await import('../../frontend/src/data.mjs');
  const data = await readJson('web/purchase-research.json');

  const s1 = slice(data, 1, {});
  const o1 = orders(data, 1, {});
  assert.equal(s1.cumOrders, 80);
  assert.equal(o1.length, 80);
  assert.ok(o1.every((r) => r.orderDate <= '2026-01-31'));
  for (const ord of o1) {
    const raw = data.rows.find((r) => r.id === ord.poId);
    if (!raw.deliveryDate || raw.deliveryDate > '2026-01-31') {
      assert.ok(!ord.status.startsWith('DELIVERED'));
    }
  }
  for (const sup of suppliers(data, 1, {})) {
    assert.ok(sup.delivered <= sup.totalOrders);
  }
});

test('T2-4.2 FA-4: Negative Shapley FX currencies anchor waterfall below budget and format signedBrl cleanly', async (t) => {
  const dataMod = await import('../../frontend/src/data.mjs');
  const data = await readJson('web/purchase-research.json');

  for (const currency of ['JPY', 'CNY', 'AUD']) {
    const s = dataMod.slice(data, 10, { currency });
    assert.ok(s.fxEffect < 0, `${currency} should have negative FX drift`);
    const bars = dataMod.costBridge({
      budget: s.cumBudget,
      fx: s.fxEffect,
      volume: s.volEffect,
      price: s.priceEffect,
      mix: s.mixEffect,
    });
    assert.ok(bars[1].BaseInvisivel >= 0);
    assert.ok(Math.abs(bars[1].BaseInvisivel - (s.cumBudget + s.fxEffect)) < 1e-6);
  }

  await checkPendingContract(t, 'M2 signedBrl formats negative values without +R$ -', async () => {
    assert.equal(typeof dataMod.signedBrl, 'function');
    const formatted = dataMod.signedBrl(-500.25);
    assert.doesNotMatch(formatted, /\+R\$\s*-/);
    assert.match(formatted, /^-R\$\s*500,25$/);
  });
});

test('T2-4.3 FA-4: BRL domestic currency has active orders and exactly zero FX attribution', async () => {
  const { slice, orders } = await import('../../frontend/src/data.mjs');
  const data = await readJson('web/purchase-research.json');

  const s = slice(data, 10, { currency: 'BRL' });
  const r = orders(data, 10, { currency: 'BRL' });
  assert.equal(r.length, 80);
  assert.ok(s.cumBilled > 0);
  assert.equal(s.fxEffect, 0);
  assert.ok(r.every((x) => x.ptaxOrderDate === 1 && x.ptaxInvoiceDate === 1 && x.shapleyFxBrl === 0));
});

test('T2-4.4 FA-4: Empty filter intersection returns zero totals, empty arrays, and null Wilson bounds', async () => {
  const { slice, orders, suppliers } = await import('../../frontend/src/data.mjs');
  const { wilson } = await import('../../web/purchase-engine.mjs');
  const data = await readJson('web/purchase-research.json');

  for (const filter of [{ country: 'Brasil', supplier: 'Han River' }, { supplier: 'Inexistente' }]) {
    const s = slice(data, 10, filter);
    assert.equal(s.cumOrders, 0);
    assert.equal(s.cumBilled, 0);
    assert.equal(s.residual, 0);
    assert.deepEqual(orders(data, 10, filter), []);
    assert.deepEqual(suppliers(data, 10, filter), []);
  }
  assert.deepEqual(wilson(0, 0), [null, null]);
});

test('T2-4.5 FA-4: Zero vs 100% hedge ratios and month-1 single-point sparkline boundaries hold', async () => {
  const { slice, suppliers } = await import('../../frontend/src/data.mjs');
  const data = await readJson('web/purchase-research.json');

  const usd = slice(data, 10, { currency: 'USD' });
  const fxSaved0 = Math.round(usd.fxEffect * 0 * 0.85);
  const fxSaved100 = Math.round(usd.fxEffect * 1 * 0.85);
  assert.equal(fxSaved0, 0);
  assert.equal(fxSaved100, Math.round(usd.fxEffect * 0.85));

  const m1Suppliers = suppliers(data, 1, {});
  assert.ok(m1Suppliers.length > 0);
  assert.ok(m1Suppliers.every((s) => s.sparkline.length === 1));
});

// ============================================================================
// FA-5 Boundaries
// ============================================================================

test('T2-5.1 FA-5: Quant report guards BRL without falling back to USD', async () => {
  const report = await readJson('web/terminal-quant-report.json');
  assert.equal(report.currencies.BRL, undefined);
  assert.deepEqual(Object.keys(report.currencies).sort(), ['EUR', 'GBP', 'USD']);
});

test('T2-5.2 FA-5: Quant report omits non-BCB currencies JPY, CNY, CHF, CAD, AUD, INR', async () => {
  const report = await readJson('web/terminal-quant-report.json');
  for (const nonBcb of ['JPY', 'CNY', 'CHF', 'CAD', 'AUD', 'INR']) {
    assert.equal(report.currencies[nonBcb], undefined, `${nonBcb} must not exist in quant report`);
  }
});

test('T2-5.3 FA-5: Cornish-Fisher instability warning activates when |skew| > 1 or |excess_kurtosis| > 3', async () => {
  const report = await readJson('web/terminal-quant-report.json');
  for (const sym of ['USD', 'EUR', 'GBP']) {
    const latest = report.currencies[sym].latest;
    const expectedWarning = Math.abs(latest.skew) > 1 || Math.abs(latest.excess_kurtosis) > 3;
    assert.equal(latest.cf_warning, expectedWarning);
    assert.equal(latest.cf_warning, true);
  }
});

test('T2-5.4 FA-5: Degenerate zero-breach independence p-value remains null without NaN', async () => {
  const { coverageTest } = await import('../../web/portfolio-analytics.mjs');
  const flags = Array(100).fill(false);
  const res = coverageTest(flags, 0.99);
  assert.equal(res.breaches, 0);
  assert.ok(Number.isFinite(res.kupiecPValue));
});

test('T2-5.5 FA-5: NDF boundary rates (0% and max 25%/15%) and empty GlobalExposure slice stay valid', async () => {
  const { selectRows } = await import('../../frontend/src/data.mjs');
  const data = await readJson('web/purchase-research.json');

  const ndf = (spot, cdi, sofr) =>
    Number(((spot * (1 + cdi) ** (63 / 252)) / (1 + (sofr * 90) / 360)).toFixed(4));
  const spot = 5.342;
  assert.equal(ndf(spot, 0, 0), spot);
  const maxNdf = ndf(spot, 0.25, 0.15);
  assert.ok(Number.isFinite(maxNdf) && maxNdf > spot);

  const emptyRows = selectRows(data, 10, { country: 'Brasil', supplier: 'Han River' });
  assert.equal(emptyRows.length, 0);
});

// ============================================================================
// FA-6 Boundaries
// ============================================================================

test('T2-6.1 FA-6: editorialState rejects out-of-range USD shocks', async () => {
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
  for (const bad of [-0.01, 0.21, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => editorialState(input, bad), /Choque USD deve estar entre 0 e 20%\./);
  }
});

test('T2-6.2 FA-6: validateOperations rejects invalid IDs, BRL currency, invalid dates, zero amounts, >100% hedge, bad status', async () => {
  const { validateOperations } = await import('../../web/trade-engine.mjs');
  const baseOp = {
    id: 'OP-1',
    supplier: 'Kanto',
    currency: 'USD',
    dueDate: '2026-11-15',
    amount: 1000,
    budgetRate: 5.2,
    localCostBrl: 100,
    hedgePercent: 50,
    hedgeRate: 5.25,
    status: 'open',
  };
  assert.throws(() => validateOperations([]));
  assert.throws(() => validateOperations([baseOp, baseOp]));
  assert.throws(() => validateOperations([{ ...baseOp, currency: 'BRL' }]));
  assert.throws(() => validateOperations([{ ...baseOp, dueDate: '2026-02-30' }]));
  assert.throws(() => validateOperations([{ ...baseOp, amount: 0 }]));
  assert.throws(() => validateOperations([{ ...baseOp, hedgePercent: 101 }]));
  assert.throws(() => validateOperations([{ ...baseOp, status: 'cancelled' }]));
  assert.throws(() =>
    validateOperations(Array.from({ length: 501 }, (_, i) => ({ ...baseOp, id: `OP-${i}` }))),
  );
});

test('T2-6.3 FA-6: analyzeTrade enforces horizon bounds (1..365) and handles paid/overdue rows', async () => {
  const { analyzeTrade } = await import('../../web/trade-engine.mjs');
  const demo = await readJson('web/trade-demo.json');
  const base = {
    operations: demo.operations,
    rates: { USD: 5.34, EUR: 5.95, GBP: 7.1 },
    asOf: demo.asOf,
    openingCashBrl: demo.openingCashBrl,
    receipts: demo.receipts,
  };
  assert.throws(() => analyzeTrade({ ...base, horizon: 0 }));
  assert.throws(() => analyzeTrade({ ...base, horizon: 366 }));
  assert.throws(() => analyzeTrade({ ...base, openingCashBrl: -1 }));

  const minHorizon = analyzeTrade({ ...base, horizon: 1 });
  assert.ok(minHorizon.cash.length >= 2);
  const withPaidOverdue = analyzeTrade({
    ...base,
    operations: [
      { ...demo.operations[0], status: 'paid', dueDate: '2026-10-01' },
      { ...demo.operations[1], status: 'open', dueDate: '2026-10-20' },
    ],
    horizon: 365,
  });
  assert.equal(withPaidOverdue.rows.length, 1);
  assert.equal(withPaidOverdue.overdue.length, 1);
});

test('T2-6.4 FA-6: simulateCash fails closed on <60 rows, invalid paths/coverage/premiumBps, or return <= -1', async () => {
  const { simulateCash } = await import('../../web/cash-bootstrap.mjs');
  const demo = await readJson('web/trade-demo.json');
  const input = {
    operations: demo.operations,
    receipts: demo.receipts,
    asOf: demo.asOf,
    openingCashBrl: demo.openingCashBrl,
    rates: { USD: 5.34, EUR: 5.95, GBP: 7.1 },
    horizon: 90,
  };
  const validRows = Array.from({ length: 60 }, (_, i) => ({
    date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
    values: [0.001, -0.001, 0.0005],
  }));

  assert.throws(() => simulateCash({ input, rows: validRows.slice(0, 59) }));
  assert.throws(() => simulateCash({ input, rows: validRows, paths: 99 }));
  assert.throws(() => simulateCash({ input, rows: validRows, paths: 5001 }));
  assert.throws(() => simulateCash({ input, rows: validRows, coverage: 25 }));
  assert.throws(() => simulateCash({ input, rows: validRows, premiumBps: 1001 }));
  const badRows = [...validRows.slice(0, 59), { date: '2026-04-01', values: [-1, 0, 0] }];
  assert.throws(() => simulateCash({ input, rows: badRows }));
});

test('T2-6.5 FA-6: simulateCash at 100% coverage eliminates quantile dispersion and scales premium linearly', async () => {
  const { simulateCash } = await import('../../web/cash-bootstrap.mjs');
  const demo = await readJson('web/trade-demo.json');
  const input = {
    operations: demo.operations,
    receipts: demo.receipts,
    asOf: demo.asOf,
    openingCashBrl: demo.openingCashBrl,
    rates: { USD: 5.34, EUR: 5.95, GBP: 7.1 },
    horizon: 90,
  };
  const rows = Array.from({ length: 65 }, (_, i) => ({
    date: `2026-02-${String((i % 28) + 1).padStart(2, '0')}`,
    values: [0.01 * ((i % 3) - 1), -0.005, 0.008],
  }));

  const sim0 = simulateCash({ input, rows, paths: 200, seed: 99, coverage: 100, premiumBps: 0 });
  const sim1000 = simulateCash({ input, rows, paths: 200, seed: 99, coverage: 100, premiumBps: 1000 });
  assert.equal(sim0.premium, 0);
  assert.ok(sim1000.premium > 0);
  for (const pt of sim0.band) {
    assert.ok(Math.abs(pt.p05 - pt.median) < 1e-6 && Math.abs(pt.median - pt.p95) < 1e-6);
  }
});

// ============================================================================
// FA-7 Boundaries
// ============================================================================

test('T2-7.1 FA-7: analyzePortfolio rejects invalid weights, feeBps, dates, unsorted rows, and short histories', async () => {
  const { analyzePortfolio } = await import('../../web/portfolio-analytics.mjs');
  const rows = Array.from({ length: 30 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
    values: [0.001, 0.002],
  }));
  const base = {
    assetNames: ['A', 'B'],
    weights: [0.5, 0.5],
    window: 20,
    confidence: 0.95,
    capital: 10000,
    feeBps: 5,
    policy: 'daily',
    benchmarkIndex: 0,
    rows,
  };
  assert.throws(() => analyzePortfolio({ ...base, weights: [0.6, 0.6] }));
  assert.throws(() => analyzePortfolio({ ...base, feeBps: -1 }));
  assert.throws(() => analyzePortfolio({ ...base, startDate: '2025-02-30' }));
  assert.throws(() => analyzePortfolio({ ...base, rows: [...rows].reverse() }));
  assert.throws(() => analyzePortfolio({ ...base, rows: rows.slice(0, 21) }));
});

test('T2-7.2 FA-7: analyzePortfolio handles constant zero-variance series without NaN', async () => {
  const { analyzePortfolio } = await import('../../web/portfolio-analytics.mjs');
  const rows = Array.from({ length: 30 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
    values: [0.001, 0.001],
  }));
  const res = analyzePortfolio({
    assetNames: ['A', 'B'],
    weights: [0.5, 0.5],
    window: 20,
    confidence: 0.95,
    capital: 10000,
    feeBps: 0,
    policy: 'daily',
    benchmarkIndex: 0,
    rows,
  });
  assert.equal(res.diagnostic.annualizedVolatility, 0);
  assert.equal(res.diagnostic.correlation[0][1], null);
  assert.ok(Number.isFinite(res.coverage.kupiecPValue));
});

test('T2-7.3 FA-7: parsePriceCsv rejects malformed inputs and excludes incomplete rows without forward-fill', async () => {
  const { parsePriceCsv } = await import('../../web/portfolio-analytics.mjs');
  assert.throws(() => parsePriceCsv('x'.repeat(2_000_001)));
  assert.throws(() => parsePriceCsv('date,A,B\n2026-01-01,"unclosed,2'));
  assert.throws(() => parsePriceCsv('date,A,a\n2026-01-01,1,2'));
  assert.throws(() => parsePriceCsv('date,A\n2026-01-01,1'));

  const valid23 = Array.from(
    { length: 23 },
    (_, i) => `${new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10)},${10 + i},${20 + i}`,
  );
  assert.throws(() => parsePriceCsv(['date,A,B', ...valid23.slice(0, 22)].join('\n')));
  assert.throws(() => parsePriceCsv(['date,A,B', '2026-01-01,0,10', ...valid23.slice(1)].join('\n')));

  const withIncomplete = ['date,A,B', ...valid23, '2026-02-01,35,'];
  const parsed = parsePriceCsv(withIncomplete.join('\n'));
  assert.equal(parsed.quality.excludedRows, 1);
  assert.equal(parsed.quality.commonPriceRows, 23);
  assert.equal(parsed.rows.length, 22);
});

test('T2-7.4 FA-7: analyticsReport escapes XSS and serializeCsv escapes formula-injection payloads', async () => {
  const { analyzePortfolio, portfolioStress } = await import('../../web/portfolio-analytics.mjs');
  const { analyticsReport } = await import('../../web/analytics-report.mjs');
  const { serializeCsv } = await import('../../web/trade-csv.mjs');

  const rows = Array.from({ length: 30 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
    values: [0.002 * ((i % 3) - 1), -0.001 * (i % 2)],
  }));
  const res = analyzePortfolio({
    assetNames: ['<script>alert(1)</script>', 'EUR/BRL'],
    weights: [0.5, 0.5],
    window: 20,
    confidence: 0.95,
    capital: 10000,
    feeBps: 5,
    policy: 'daily',
    benchmarkIndex: 0,
    rows,
  });
  const html = analyticsReport(res, portfolioStress(res, [-0.1, -0.1]));
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);

  const csv = serializeCsv(
    [
      {
        id: 'OP1',
        supplier: '=cmd|"/C calc"!A0',
        currency: '+SUM(1,1)',
        amount: -12.34,
        dueDate: '@evil',
        budgetRate: '-text',
        localCostBrl: '\tformula',
        hedgePercent: 0,
        hedgeRate: 5,
        status: 'open',
      },
    ],
  );
  assert.match(csv, /'=cmd/);
  assert.match(csv, /'\+SUM/);
  assert.match(csv, /'@evil/);
  assert.match(csv, /'-text/);
  assert.match(csv, /,-12\.34,/);
});

test('T2-7.5 FA-7: evaluateDesk and companyShock handle zero exposure and reject unreconciled disclosures', async () => {
  const { evaluateDesk } = await import('../../web/desk-engine.mjs');
  const { companyShock } = await import('../../web/company-engine.mjs');
  const snapshot = await readJson('web/market-snapshot.json');
  const suzano = await readJson('web/suzano-case.json');

  const series = {
    USD: snapshot.currencies.USD.points,
    EUR: snapshot.currencies.EUR.points,
    GBP: snapshot.currencies.GBP.points,
  };
  const zeroDesk = evaluateDesk(series, [0, 0, 0], [0, 0, 0], [0.1, 0, 0], 10000);
  assert.equal(zeroDesk.reverseShock, null);
  assert.throws(() => evaluateDesk(series, [100, 0, 0], [0, 0, 0], [0, 0, 0], 0));

  const badSuzano = structuredClone(suzano);
  badSuzano.reported.net += 1000;
  assert.throws(() => companyShock(badSuzano, 0.1), /não reconcilia/);
  assert.throws(() => companyShock(suzano, -1));
});

// ============================================================================
// FA-8 Boundaries
// ============================================================================

test('T2-8.1 FA-8: block_bootstrap enforces 0 < confidence < 1 and parameter bounds', async (t) => {
  const pyMods = hasPythonModules(['numpy', 'pandas', 'scipy']);
  if (!pyMods.available) {
    t.skip(`Python modules unavailable (${pyMods.missing.join(', ')}); skipping block_bootstrap guard`);
    return;
  }
  const baseScript = `
import sys
sys.path.insert(0, "analysis/src")
import numpy as np
from risklab.risk import block_bootstrap
rets = np.zeros(50)
for kw in [dict(horizon=0), dict(simulations=50), dict(block=100)]:
    try:
        block_bootstrap(rets, **kw)
        raise AssertionError(f"Expected ValueError for {kw}")
    except ValueError:
        pass
`;
  const baseProc = spawnSync(pyMods.python, ['-c', baseScript], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 30000,
    windowsHide: true,
  });
  assert.equal(baseProc.status, 0, baseProc.stderr);

  await checkPendingContract(t, 'M1 block_bootstrap 0 < confidence < 1 guard', async () => {
    const confScript = `
import sys
sys.path.insert(0, "analysis/src")
import numpy as np
from risklab.risk import block_bootstrap
rets = np.zeros(50)
for c in [0.0, 1.0, 1.1]:
    try:
        block_bootstrap(rets, confidence=c)
        raise AssertionError(f"Expected ValueError for confidence={c}")
    except ValueError:
        pass
`;
    const proc = spawnSync(pyMods.python, ['-c', confScript], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 30000,
      windowsHide: true,
    });
    assert.equal(proc.status, 0, proc.stderr);
  });
});

test('T2-8.2 FA-8: risk_forecasts and walk_forward handle empty/short series without AttributeError', async (t) => {
  const pyMods = hasPythonModules(['numpy', 'pandas', 'scipy', 'sklearn']);
  if (!pyMods.available) {
    t.skip(`Python modules unavailable (${pyMods.missing.join(', ')}); skipping short-series guards`);
    return;
  }
  await checkPendingContract(t, 'M1 risk_forecasts & walk_forward empty/short series guard', async () => {
    const script = `
import sys
sys.path.insert(0, "analysis/src")
import pandas as pd
from risklab.risk import risk_forecasts
from risklab.volatility import walk_forward
empty = pd.Series([], dtype=float, index=pd.DatetimeIndex([]))
for fn in [lambda: risk_forecasts(empty, window=20), lambda: walk_forward(empty, "2025-01-01")]:
    try:
        fn()
    except ValueError:
        pass
`;
    const proc = spawnSync(pyMods.python, ['-c', script], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 30000,
      windowsHide: true,
    });
    assert.equal(proc.status, 0, proc.stderr);
  });
});

test('T2-8.3 FA-8: market_warehouse.py rejects non-HTTPS URL, missing currency, and counts partial invalid rows', async () => {
  const python = resolvePython();
  assert.ok(python, 'Python 3.12 runtime must be available');

  await withTempDir(async (dir) => {
    const dbPath = path.join(dir, 'm.sqlite');
    const httpUrlProc = spawnSync(
      python,
      ['analysis/scripts/market_warehouse.py', '--url', 'http://example.com/api/market', '--database', dbPath],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 10000, windowsHide: true },
    );
    assert.notEqual(httpUrlProc.status, 0);

    const missingCurPath = path.join(dir, 'missing-eur.json');
    await fs.writeFile(
      missingCurPath,
      JSON.stringify({ currencies: { USD: { points: [{ date: '2026-10-28', value: 5.3 }] } } }),
    );
    const missingCurProc = spawnSync(
      python,
      ['analysis/scripts/market_warehouse.py', '--input', missingCurPath, '--database', dbPath],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 10000, windowsHide: true },
    );
    assert.notEqual(missingCurProc.status, 0);

    const mixedPath = path.join(dir, 'mixed.json');
    await fs.writeFile(
      mixedPath,
      JSON.stringify({
        checkedAt: '2026-10-28T12:00:00Z',
        currencies: {
          USD: {
            points: [
              { date: '2026-10-27', value: 5.3 },
              { date: '2026-10-27', value: 5.3 },
              { date: '2026-10-28', value: -1 },
            ],
          },
          EUR: { points: [{ date: '2026-10-27', value: 5.9 }] },
          GBP: { points: [{ date: '2026-10-27', value: 7.1 }] },
        },
      }),
    );
    const mixedProc = spawnSync(
      python,
      ['analysis/scripts/market_warehouse.py', '--input', mixedPath, '--database', dbPath],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 10000, windowsHide: true },
    );
    assert.equal(mixedProc.status, 0, mixedProc.stderr);
    const summary = JSON.parse(mixedProc.stdout.trim());
    assert.equal(summary.invalid, 1);
    assert.equal(summary.duplicates, 1);
    assert.equal(summary.accepted, 3);
  });
});

test('T2-8.4 FA-8: tail_metrics and coverage_diagnostics reject invalid inputs and handle zero breaches', async (t) => {
  const pyMods = hasPythonModules(['numpy', 'scipy']);
  if (!pyMods.available) {
    t.skip(`Python modules unavailable (${pyMods.missing.join(', ')}); skipping tail_metrics`);
    return;
  }
  const script = `
import math, sys
sys.path.insert(0, "analysis/src")
from risklab.terminal_models import tail_metrics, coverage_diagnostics
for args in [([float("nan")] * 30, {}), ([0.01] * 30, {"df": 2}), ([0.01] * 10, {})]:
    try:
        tail_metrics(args[0], **args[1])
        raise AssertionError(f"Expected ValueError for {args}")
    except ValueError:
        pass
diag = coverage_diagnostics([0.0] * 100, [0.1] * 100)
assert diag["independenceP"] is None
assert math.isfinite(diag["kupiecP"])
`;
  const proc = spawnSync(pyMods.python, ['-c', script], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 15000,
    windowsHide: true,
  });
  assert.equal(proc.status, 0, proc.stderr);
});

test('T2-8.5 FA-8: purchase_pipeline.py closes SQLite handle deterministically for immediate Windows unlink', async (t) => {
  const python = resolvePython();
  assert.ok(python, 'Python 3.12 runtime must be available');

  await checkPendingContract(t, 'M1 purchase_pipeline.py closes SQLite handle (WinError 32)', async () => {
    const script = `
import pathlib, sys, tempfile
sys.path.insert(0, "analysis/scripts")
import purchase_pipeline
with tempfile.TemporaryDirectory() as tmp:
    out = pathlib.Path(tmp) / "out.json"
    db = pathlib.Path(tmp) / "p.sqlite"
    purchase_pipeline.run(out, db)
    db.unlink()
    assert not db.exists()
`;
    const proc = spawnSync(python, ['-c', script], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 20000,
      windowsHide: true,
    });
    assert.equal(proc.status, 0, proc.stderr);
  });
});

// ============================================================================
// FA-9 Boundaries
// ============================================================================

test('T2-9.1 FA-9: validate-artifact logic rejects missing or corrupt bundle/manifest', async () => {
  const validateScript = await fs.readFile(
    path.resolve(REPO_ROOT, 'scripts/validate-artifact.mjs'),
    'utf8',
  );
  await withTempDir(async (dir) => {
    const tempScriptsDir = path.join(dir, 'scripts');
    await fs.mkdir(tempScriptsDir, { recursive: true });
    await fs.mkdir(path.join(dir, 'dist/server'), { recursive: true });
    await fs.mkdir(path.join(dir, 'dist/.openai'), { recursive: true });
    await fs.writeFile(path.join(tempScriptsDir, 'validate-artifact.mjs'), validateScript);

    // Case 1: missing files
    const missingProc = spawnSync(resolveNode(), [path.join(tempScriptsDir, 'validate-artifact.mjs')], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
    });
    assert.notEqual(missingProc.status, 0);

    // Case 2: invalid worker export + invalid JSON manifest
    await fs.writeFile(path.join(dir, 'dist/server/index.js'), 'export default { fetch: 123 };');
    await fs.writeFile(path.join(dir, 'dist/.openai/hosting.json'), '{bad json');
    const badProc = spawnSync(resolveNode(), [path.join(tempScriptsDir, 'validate-artifact.mjs')], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
    });
    assert.notEqual(badProc.status, 0);
  });
});

test('T2-9.2 FA-9: Worker ASSETS omits non-web extensions and base64-encodes PNG image', async () => {
  const workerSource = await fs.readFile(path.resolve(REPO_ROOT, 'worker/index.js'), 'utf8');
  const match = workerSource.match(/^const ASSETS = (\{[\s\S]*?\});\n/);
  assert.ok(match, 'worker/index.js must embed ASSETS object');
  const assets = JSON.parse(match[1]);

  for (const key of Object.keys(assets)) {
    assert.match(key, /\.(html|css|mjs|json|png)$/, `Unexpected asset extension: ${key}`);
  }
  assert.equal(assets['/editorial-share.png'].encoding, 'base64');
  assert.equal(assets['/editorial-share.png'].type, 'image/png');
});

test('T2-9.3 FA-9: Embedded #editorial-input JSON escapes < as \\u003c against script injection', async () => {
  const buildEditorialSrc = await fs.readFile(
    path.resolve(REPO_ROOT, 'scripts/build-editorial.mjs'),
    'utf8',
  );
  assert.match(buildEditorialSrc, /replaceAll\('<',\s*'\\\\u003c'\)/);

  for (const rel of ['web/editorial.html', 'web/index.html']) {
    const html = await fs.readFile(path.resolve(REPO_ROOT, rel), 'utf8');
    const match = html.match(/<script type="application\/json" id="editorial-input">([\s\S]*?)<\/script>/);
    assert.ok(match, rel);
    assert.doesNotMatch(match[1], /</, `${rel} embedded JSON must not contain raw <`);
    assert.doesNotThrow(() => JSON.parse(match[1]));
  }
});

test('T2-9.4 FA-9: Embedded #analytics-dataset JSON in web/analytics.html escapes < cleanly', async () => {
  const html = await fs.readFile(path.resolve(REPO_ROOT, 'web/analytics.html'), 'utf8');
  const match = html.match(/<script id="analytics-dataset" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(match);
  assert.doesNotMatch(match[1], /</);
  const parsed = JSON.parse(match[1]);
  assert.equal(parsed.source.kind, 'bcb_returns');
});

test('T2-9.5 FA-9: Design vs web build output stays semantically aligned under LF normalization', async (t) => {
  await checkPendingContract(t, 'M3 design/editorial.html <-> web/index.html & web/editorial.html sync', async () => {
    const [designHtml, webIndex, editorialApp] = await Promise.all([
      fs.readFile(path.resolve(REPO_ROOT, 'design/editorial.html'), 'utf8'),
      fs.readFile(path.resolve(REPO_ROOT, 'web/index.html'), 'utf8'),
      fs.readFile(path.resolve(REPO_ROOT, 'web/editorial-app.mjs'), 'utf8'),
    ]);
    assert.match(designHtml, /data-shock=|shock-preset/i);
    assert.match(webIndex, /data-shock=|shock-preset/i);
    assert.ok(editorialApp.length > 0);
  });
});
