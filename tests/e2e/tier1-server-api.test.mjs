import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import {
  REPO_ROOT,
  allocateFreePort,
  calculateJavaCostSpec,
  checkPendingContract,
  compileAndStartJavaServer,
  hasJavaToolchain,
  importIsolatedWorker,
  killChildProcess,
  mockBcbFetch,
  readJson,
  resolveNode,
  startIsolatedWorkerServer,
  startMockJavaServer,
  waitForHttpOk,
  withTempDir,
} from './helpers.mjs';

// ============================================================================
// FA-1: HTTP Routing, Static Serving & Security Headers
// ============================================================================

test('T1-1.1 FA-1: Root and terminal HTML routes return 200 with security headers', async () => {
  const srv = await startIsolatedWorkerServer();
  try {
    for (const route of ['/', '/terminal.html']) {
      const res = await fetch(`${srv.url}${route}`);
      assert.equal(res.status, 200, route);
      assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.equal(res.headers.get('cache-control'), 'no-cache');
      const html = await res.text();
      assert.match(html, /<div id="root">/);
      assert.match(html, /\/terminal-react\.mjs/);
    }

    const indexRes = await fetch(`${srv.url}/index.html`);
    assert.equal(indexRes.status, 200);
    assert.equal(indexRes.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(indexRes.headers.get('x-content-type-options'), 'nosniff');
  } finally {
    await srv.close();
  }
});

test('T1-1.2 FA-1: All standalone lab HTML pages and bundled assets resolve with expected MIME types', async () => {
  const srv = await startIsolatedWorkerServer();
  try {
    const routes = [
      ['/editorial.html', 'text/html; charset=utf-8'],
      ['/analytics.html', 'text/html; charset=utf-8'],
      ['/data-explorer.html', 'text/html; charset=utf-8'],
      ['/operations.html', 'text/html; charset=utf-8'],
      ['/bi.html', 'text/html; charset=utf-8'],
      ['/performance.html', 'text/html; charset=utf-8'],
      ['/research.html', 'text/html; charset=utf-8'],
      ['/terminal-react.mjs', 'text/javascript; charset=utf-8'],
      ['/terminal-react.css', 'text/css; charset=utf-8'],
      ['/purchase-research.json', 'application/json; charset=utf-8'],
      ['/terminal-quant-report.json', 'application/json; charset=utf-8'],
      ['/market-snapshot.json', 'application/json; charset=utf-8'],
    ];

    for (const [route, expectedType] of routes) {
      const res = await fetch(`${srv.url}${route}`);
      assert.equal(res.status, 200, `${route} status`);
      assert.equal(res.headers.get('content-type'), expectedType, `${route} content-type`);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff', `${route} nosniff`);
      const text = await res.text();
      assert.ok(text.length > 0, `${route} should be non-empty`);
      if (route.endsWith('.json')) {
        assert.doesNotThrow(() => JSON.parse(text), `${route} must be valid JSON`);
      }
    }
  } finally {
    await srv.close();
  }
});

test('T1-1.3 FA-1: HEAD requests match GET headers with zero-byte body', async () => {
  const bcbMock = mockBcbFetch('updated');
  const srv = await startIsolatedWorkerServer();
  try {
    for (const route of ['/', '/editorial-share.png', '/api/market']) {
      const getRes = await fetch(`${srv.url}${route}`);
      const headRes = await fetch(`${srv.url}${route}`, { method: 'HEAD' });
      assert.equal(headRes.status, getRes.status, route);
      assert.equal(
        headRes.headers.get('content-type'),
        getRes.headers.get('content-type'),
        `${route} content-type`,
      );
      const buf = await headRes.arrayBuffer();
      assert.equal(buf.byteLength, 0, `${route} HEAD body must be empty`);
    }
  } finally {
    await srv.close();
    bcbMock.restore();
  }
});

test('T1-1.4 FA-1: PNG share image serves intact 1200x627 PNG bytes', async () => {
  const srv = await startIsolatedWorkerServer();
  try {
    const res = await fetch(`${srv.url}/editorial-share.png`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(bytes.readUInt32BE(16), 1200);
    assert.equal(bytes.readUInt32BE(20), 627);
  } finally {
    await srv.close();
  }
});

test('T1-1.5 FA-1: Health endpoints return 200 OK across render-server, Java service, and M3 worker contract', async (t) => {
  const javaSrv = await startMockJavaServer();
  const port = await allocateFreePort();
  const renderProc = spawn(resolveNode(), ['scripts/render-server.mjs'], {
    cwd: REPO_ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  try {
    const healthRes = await waitForHttpOk(`http://127.0.0.1:${port}/healthz`);
    assert.equal(healthRes.status, 200);
    const bodyText = await healthRes.text();
    assert.ok(bodyText.length > 0);

    const javaHealth = await fetch(`${javaSrv.url}/health`);
    assert.equal(javaHealth.status, 200);
    assert.deepEqual(await javaHealth.json(), { status: 'ok', engine: 'java-bigdecimal' });

    await checkPendingContract(t, 'worker /healthz returns 200 JSON { status: "ok" }', async () => {
      const srv = await startIsolatedWorkerServer();
      try {
        const wRes = await fetch(`${srv.url}/healthz`);
        assert.equal(wRes.status, 200);
        assert.match(wRes.headers.get('content-type') || '', /application\/json/);
        assert.deepEqual(await wRes.json(), { status: 'ok' });
      } finally {
        await srv.close();
      }
    });
  } finally {
    await killChildProcess(renderProc);
    await javaSrv.close();
  }
});

// ============================================================================
// FA-2: /api/market BCB/SGS Proxy, Validation & Caching
// ============================================================================

test('T1-2.1 FA-2: marketResponse merges valid BCB points and reports status updated', async () => {
  const { marketResponse } = await importIsolatedWorker();
  const sample = {
    1: [
      { data: '28/10/2026', valor: '5.3400' },
      { data: '29/10/2026', valor: '5.3510' },
    ],
    21619: [
      { data: '28/10/2026', valor: '5.9500' },
      { data: '29/10/2026', valor: '5.9610' },
    ],
    21623: [
      { data: '28/10/2026', valor: '7.1000' },
      { data: '29/10/2026', valor: '7.1150' },
    ],
  };
  const payload = await marketResponse(async (url) => {
    const id = Number(String(url).match(/bcdata\.sgs\.(\d+)\/dados/)[1]);
    return Response.json(sample[id]);
  }, new Date('2026-10-29T18:00:00Z'));

  assert.equal(payload.status, 'updated');
  assert.equal(payload.provider, 'Banco Central do Brasil / SGS');
  assert.equal(payload.frequency, 'daily_reference');
  for (const sym of ['USD', 'EUR', 'GBP']) {
    const c = payload.currencies[sym];
    assert.equal(c.status, 'updated');
    assert.ok(c.points.length <= 800 && c.points.length >= 2);
    for (let i = 1; i < c.points.length; i++) {
      assert.ok(c.points[i].date > c.points[i - 1].date, `${sym} points must be strictly sorted`);
    }
    assert.ok(c.points.at(-1).date <= '2026-10-29');
  }
});

test('T1-2.2 FA-2: SGS upstream requests hit only fixed series endpoints with date filters', async () => {
  const { marketResponse } = await importIsolatedWorker();
  const urls = [];
  const sample = [
    { data: '28/10/2026', valor: '5.1' },
    { data: '29/10/2026', valor: '5.2' },
  ];
  await marketResponse(async (url) => {
    urls.push(String(url));
    return Response.json(sample);
  }, new Date('2026-10-29T15:00:00Z'));

  assert.equal(urls.length, 3);
  const expectedIds = new Set(['1', '21619', '21623']);
  for (const raw of urls) {
    const u = new URL(raw);
    assert.equal(u.origin, 'https://api.bcb.gov.br');
    const match = u.pathname.match(/^\/dados\/serie\/bcdata\.sgs\.(\d+)\/dados$/);
    assert.ok(match && expectedIds.delete(match[1]), `Unexpected SGS URL: ${raw}`);
    assert.equal(u.searchParams.get('formato'), 'json');
    assert.match(u.searchParams.get('dataInicial') || '', /^01\/01\/\d{4}$/);
    assert.equal(u.searchParams.get('dataFinal'), '29/10/2026');
  }
  assert.equal(expectedIds.size, 0);
});

test('T1-2.3 FA-2: validateSeries parses dd/mm/yyyy rows and sorts out-of-order entries', async () => {
  const { validateSeries } = await importIsolatedWorker();
  const rows = validateSeries([
    { data: '26/10/2026', valor: '5.20' },
    { data: '23/10/2026', valor: '5.10' },
  ]);
  assert.deepEqual(rows, [
    { date: '2026-10-23', value: 5.1 },
    { date: '2026-10-26', value: 5.2 },
  ]);
});

test('T1-2.4 FA-2: GET /api/market HTTP response returns valid schema and cache/security headers', async () => {
  const bcbMock = mockBcbFetch('updated');
  const srv = await startIsolatedWorkerServer();
  try {
    const res = await fetch(`${srv.url}/api/market`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'public, max-age=900');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    const body = await res.json();
    assert.equal(body.status, 'updated');
    assert.ok(Date.parse(body.checkedAt) > 0);
    assert.deepEqual(Object.keys(body.currencies).sort(), ['EUR', 'GBP', 'USD']);
    assert.equal(body.currencies.USD.points.at(-1).value, 5.362);
  } finally {
    await srv.close();
    bcbMock.restore();
  }
});

test('T1-2.5 FA-2: /api/market coalesces concurrent refreshes and serves 15-minute memory cache', async () => {
  const bcbMock = mockBcbFetch('updated');
  const srv = await startIsolatedWorkerServer();
  try {
    const [r1, r2] = await Promise.all([
      fetch(`${srv.url}/api/market`),
      fetch(`${srv.url}/api/market`),
    ]);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    const [b1, b2] = await Promise.all([r1.json(), r2.json()]);
    assert.equal(bcbMock.calls.length, 3, 'Concurrent requests must coalesce to 1 upstream batch (3 series)');
    assert.equal(b1.checkedAt, b2.checkedAt);

    const r3 = await fetch(`${srv.url}/api/market`);
    assert.equal(r3.status, 200);
    const b3 = await r3.json();
    assert.equal(bcbMock.calls.length, 3, 'Sequential request within 15m TTL must hit memory cache');
    assert.equal(b3.checkedAt, b1.checkedAt);
  } finally {
    await srv.close();
    bcbMock.restore();
  }
});

// ============================================================================
// FA-3: /api/java/price Proxy & Java 17 BigDecimal Costing Contract
// ============================================================================

test('T1-3.1 FA-3: Java /api/price computes exact BigDecimal HALF_UP 2dp costing', async () => {
  const toolchain = hasJavaToolchain();
  const payloadBody = new URLSearchParams({
    currency: 'USD',
    amount: '1000',
    referenceRate: '5',
    fixedFraction: '0.25',
    fixedRate: '4.8',
    localCost: '100',
    shock: '0.1',
  }).toString();

  await withTempDir(async (dir) => {
    const srv = toolchain.available
      ? await compileAndStartJavaServer(dir)
      : await startMockJavaServer();
    try {
      const res = await fetch(`${srv.url}/api/price`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: payloadBody,
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), 'application/json');
      assert.equal(res.headers.get('cache-control'), 'no-store');
      const data = await res.json();
      assert.deepEqual(data, {
        engine: 'java-bigdecimal',
        baseline: 5050,
        stressed: 5425,
        impact: 375,
      });
    } finally {
      await srv.close();
    }
  });
});

test('T1-3.2 FA-3: Worker POST /api/java/price proxies to allowed JAVA_RISK_ORIGIN with no-store', async (t) => {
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
    const formBody = new URLSearchParams({
      currency: 'USD',
      amount: '1000',
      referenceRate: '5',
      fixedFraction: '0.25',
      fixedRate: '4.8',
      localCost: '100',
      shock: '0.1',
    }).toString();

    const res = await fetch(`${srv.url}/api/java/price`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: formBody,
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await res.json(), {
      engine: 'java-bigdecimal',
      baseline: 5050,
      stressed: 5425,
      impact: 375,
    });
    assert.equal(javaSrv.requests.length, 1);
    assert.equal(javaSrv.requests[0].contentType, 'application/x-www-form-urlencoded');
    assert.equal(javaSrv.requests[0].body, formBody);

    await checkPendingContract(t, 'worker allows local http://127.0.0.1:* JAVA_RISK_ORIGIN', async () => {
      const localSrv = await startIsolatedWorkerServer({ JAVA_RISK_ORIGIN: javaSrv.url });
      try {
        const localRes = await fetch(`${localSrv.url}/api/java/price`, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: formBody,
        });
        assert.equal(localRes.status, 200);
      } finally {
        await localSrv.close();
      }
    });
  } finally {
    await srv.close();
    bcbMock.restore();
    await javaSrv.close();
  }
});

test('T1-3.3 FA-3: verifyJavaPrice succeeds with cent-exact parity against priceOperation', async () => {
  const { priceOperation } = await import('../../web/trade-engine.mjs');
  const { verifyJavaPrice } = await import('../../web/java-pricing.mjs');
  const demo = await readJson('web/trade-demo.json');
  const rates = { USD: 5.342, EUR: 5.9515, GBP: 7.1059 };
  const row = priceOperation(demo.operations[2], rates, { USD: 0.1, EUR: 0, GBP: 0 });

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
    const result = await verifyJavaPrice(row, 0.1, (relPath, init) =>
      fetch(`${srv.url}${relPath}`, init),
    );
    assert.equal(result.engine, 'java-bigdecimal');
    assert.equal(Math.round(result.baseline * 100), row.baselineCents);
    assert.equal(Math.round(result.stressed * 100), row.scenarioCents);
    assert.equal(Math.round(result.impact * 100), row.shockImpactCents);
  } finally {
    await srv.close();
    bcbMock.restore();
    await javaSrv.close();
  }
});

test('T1-3.4 FA-3: Exposure BigDecimal parity across USD, EUR, GBP for 0% and 100% hedge', async () => {
  const { priceOperation } = await import('../../web/trade-engine.mjs');
  const javaSrv = await startMockJavaServer();
  try {
    for (const [currency, rate] of [
      ['USD', 5.342],
      ['EUR', 5.9515],
      ['GBP', 7.1059],
    ]) {
      for (const hedgePercent of [0, 100]) {
        const op = {
          id: `PAR-${currency}-${hedgePercent}`,
          supplier: 'Test Supplier',
          currency,
          amount: 1234.56,
          dueDate: '2026-11-15',
          budgetRate: rate,
          localCostBrl: 250.25,
          hedgePercent,
          hedgeRate: Number((rate + 0.05).toFixed(4)),
          status: 'open',
        };
        const shock = 0.1;
        const jsRow = priceOperation(op, { USD: 5.342, EUR: 5.9515, GBP: 7.1059 }, {
          [currency]: shock,
        });
        const body = new URLSearchParams({
          currency,
          amount: String(op.amount),
          referenceRate: String(rate),
          fixedFraction: String(hedgePercent / 100),
          fixedRate: String(op.hedgeRate),
          localCost: String(op.localCostBrl),
          shock: String(shock),
        }).toString();

        const res = await fetch(`${javaSrv.url}/api/price`, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body,
        });
        assert.equal(res.status, 200);
        const javaCost = await res.json();
        const specCost = calculateJavaCostSpec(body);
        assert.deepEqual(javaCost, specCost);
        assert.equal(Math.round(javaCost.baseline * 100), jsRow.baselineCents);
        assert.equal(Math.round(javaCost.stressed * 100), jsRow.scenarioCents);
        assert.equal(Math.round(javaCost.impact * 100), jsRow.shockImpactCents);
        if (hedgePercent === 100) {
          assert.equal(javaCost.impact, 0);
        }
      }
    }
  } finally {
    await javaSrv.close();
  }
});

test('T1-3.5 FA-3: ForwardIllustration separates 63/252 domestic and 90/360 foreign day-count', async (t) => {
  const toolchain = hasJavaToolchain();
  if (!toolchain.available) {
    t.skip('JDK 17 (javac/java) not installed on host; live ForwardIllustration execution skipped');
    return;
  }
  await withTempDir(async (dir) => {
    const compile = spawnSync(
      'javac',
      ['-d', dir, path.resolve(REPO_ROOT, 'java-risk/src/risklab/ForwardIllustration.java')],
      { encoding: 'utf8', timeout: 15000, windowsHide: true },
    );
    assert.equal(compile.status, 0, compile.stderr);
    const run = spawnSync(
      'java',
      ['-cp', dir, 'risklab.ForwardIllustration', '5.714', '0.1125', '0.0485', '63', '90'],
      { encoding: 'utf8', timeout: 10000, windowsHide: true },
    );
    assert.equal(run.status, 0, run.stderr);
    const expected = (5.714 * 1.1125 ** (63 / 252)) / (1 + (0.0485 * 90) / 360);
    const observed = Number(run.stdout.trim());
    assert.ok(Math.abs(observed - expected) < 1e-9, `${observed} vs ${expected}`);
  });
});

// ============================================================================
// FA-9: Build Pipeline, Bundled Asset Integrity & Artifact Validation
// ============================================================================

test('T1-9.1 FA-9: Built bundle outputs exist, are non-empty, and contain no dev/placeholder markers', async () => {
  const expectedFiles = [
    'web/terminal.html',
    'web/terminal-react.mjs',
    'web/terminal-react.css',
    'web/editorial.html',
    'web/index.html',
    'web/editorial-model.mjs',
    'web/analytics.html',
    'worker/index.js',
    'dist/server/index.js',
    'dist/.openai/hosting.json',
  ];
  for (const rel of expectedFiles) {
    const stat = await fs.stat(path.resolve(REPO_ROOT, rel));
    assert.ok(stat.isFile() && stat.size > 0, `${rel} must exist and be non-empty`);
  }
  const editorialHtml = await fs.readFile(path.resolve(REPO_ROOT, 'web/editorial.html'), 'utf8');
  assert.doesNotMatch(editorialHtml, /__[A-Z_]+__/);
  const analyticsHtml = await fs.readFile(path.resolve(REPO_ROOT, 'web/analytics.html'), 'utf8');
  assert.doesNotMatch(analyticsHtml, /\/\*__ANALYTICS_DATA__\*\//);
});

test('T1-9.2 FA-9: scripts/validate-artifact.mjs passes against dist/server/index.js and hosting.json', () => {
  const proc = spawnSync(resolveNode(), ['scripts/validate-artifact.mjs'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 15000,
    windowsHide: true,
  });
  assert.equal(proc.status, 0, proc.stderr);
  assert.match(proc.stdout, /Artifact is valid ESM and exports default\.fetch/);
});

test('T1-9.3 FA-9: worker/index.js and dist/server/index.js are byte-identical and serve all core ASSETS', async () => {
  const [workerBytes, distBytes] = await Promise.all([
    fs.readFile(path.resolve(REPO_ROOT, 'worker/index.js')),
    fs.readFile(path.resolve(REPO_ROOT, 'dist/server/index.js')),
  ]);
  assert.ok(workerBytes.equals(distBytes), 'worker/index.js and dist/server/index.js must be identical');

  const distMod = await importIsolatedWorker({ bundlePath: 'dist/server/index.js', useDataUrl: true });
  assert.equal(typeof distMod.default?.fetch, 'function');
  for (const assetPath of [
    '/terminal.html',
    '/editorial.html',
    '/analytics.html',
    '/data-explorer.html',
    '/operations.html',
    '/purchase-research.json',
    '/terminal-quant-report.json',
    '/editorial-share.png',
  ]) {
    const res = await distMod.default.fetch(new Request(`https://risklab.test${assetPath}`));
    assert.equal(res.status, 200, `dist bundle missing ${assetPath}`);
  }
});

test('T1-9.4 FA-9: design/editorial-model.mjs and web/editorial-model.mjs remain in sync', async (t) => {
  const [designSrc, webSrc] = await Promise.all([
    fs.readFile(path.resolve(REPO_ROOT, 'design/editorial-model.mjs'), 'utf8'),
    fs.readFile(path.resolve(REPO_ROOT, 'web/editorial-model.mjs'), 'utf8'),
  ]);
  const normalize = (s) => s.replaceAll('\r\n', '\n');
  await checkPendingContract(t, 'design/editorial-model.mjs <-> web/editorial-model.mjs LF sync', async () => {
    assert.equal(
      normalize(webSrc),
      normalize(designSrc.replace('../web/trade-engine.mjs', './trade-engine.mjs')),
    );
  });
});

test('T1-9.5 FA-9: web/terminal.html references bundled JS/CSS assets with no Vite dev /src/ refs', async () => {
  const html = await fs.readFile(path.resolve(REPO_ROOT, 'web/terminal.html'), 'utf8');
  assert.doesNotMatch(html, /\/src\/main\.tsx/);
  const jsMatch = html.match(/src="(\/terminal-react\.mjs\?v=[0-9a-f]{8})"/);
  const cssMatch = html.match(/href="(\/terminal-react\.css\?v=[0-9a-f]{8})"/);
  assert.ok(jsMatch, 'terminal.html must reference versioned /terminal-react.mjs?v=<8hex>');
  assert.ok(cssMatch, 'terminal.html must reference versioned /terminal-react.css?v=<8hex>');
  const srv = await startIsolatedWorkerServer();
  try {
    for (const asset of [jsMatch[1], cssMatch[1]]) {
      const res = await fetch(`${srv.url}${asset}`);
      assert.equal(res.status, 200, asset);
      assert.equal(res.headers.get('cache-control'), 'public, max-age=31536000, immutable', asset);
    }
    for (const asset of ['/terminal-react.mjs', '/terminal-react.css']) {
      const res = await fetch(`${srv.url}${asset}`);
      assert.equal(res.status, 200, asset);
      assert.equal(res.headers.get('cache-control'), 'no-cache', asset);
    }
  } finally {
    await srv.close();
  }
});
