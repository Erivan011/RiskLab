import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO_ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
export const STRICT_CONTRACTS = process.env.RISKLAB_E2E_STRICT === '1';

let workerImportSeq = 0;
let cachedPython = undefined;
const cachedPythonModules = new Map();
let cachedJava = undefined;

export function resolveNode() {
  return process.execPath;
}

export function resolvePython() {
  if (cachedPython !== undefined) return cachedPython;
  const candidates = [
    process.env.RISKLAB_PYTHON,
    path.resolve(REPO_ROOT, '../risklab-venv/Scripts/python.exe'),
    path.resolve(REPO_ROOT, '../risklab-venv/bin/python'),
    'C:\\Users\\dogma\\AppData\\Local\\Programs\\Python\\Python312\\python.exe',
    'python3',
    'python',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (candidate.toLowerCase().includes('windowsapps')) continue;
    const probe = spawnSync(
      candidate,
      ['-c', 'import sys; print(sys.executable)'],
      { encoding: 'utf8', timeout: 5000, windowsHide: true },
    );
    if (probe.status === 0) {
      const exe = probe.stdout.trim();
      if (exe && !exe.toLowerCase().includes('windowsapps')) {
        cachedPython = candidate;
        return cachedPython;
      }
    }
  }
  cachedPython = null;
  return null;
}

export function hasPythonModules(modules = ['numpy', 'pandas', 'scipy', 'sklearn']) {
  const key = modules.join(',');
  if (cachedPythonModules.has(key)) return cachedPythonModules.get(key);
  const python = resolvePython();
  if (!python) {
    const res = { python: null, available: false, modules: {}, missing: [...modules] };
    cachedPythonModules.set(key, res);
    return res;
  }
  const probe = spawnSync(
    python,
    [
      '-c',
      'import importlib.util, json, sys; print(json.dumps({m: importlib.util.find_spec(m) is not None for m in sys.argv[1:]}))',
      ...modules,
    ],
    { encoding: 'utf8', timeout: 10000, windowsHide: true },
  );
  if (probe.status !== 0) {
    const res = { python, available: false, modules: {}, missing: [...modules] };
    cachedPythonModules.set(key, res);
    return res;
  }
  const parsed = JSON.parse(probe.stdout.trim());
  const missing = modules.filter((m) => !parsed[m]);
  const res = { python, available: missing.length === 0, modules: parsed, missing };
  cachedPythonModules.set(key, res);
  return res;
}

export function hasJavaToolchain() {
  if (cachedJava !== undefined) return cachedJava;
  const javacProbe = spawnSync('javac', ['-version'], {
    encoding: 'utf8',
    timeout: 5000,
    windowsHide: true,
  });
  const javaProbe = spawnSync('java', ['-version'], {
    encoding: 'utf8',
    timeout: 5000,
    windowsHide: true,
  });
  const available = javacProbe.status === 0 && javaProbe.status === 0;
  cachedJava = {
    available,
    javac: 'javac',
    java: 'java',
    version: available ? `${javacProbe.stdout || javacProbe.stderr}`.trim() : null,
  };
  return cachedJava;
}

export async function allocateFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

export async function withTempDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'risklab-e2e-'));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
}

export function defaultBcbMockSeries() {
  return {
    1: [
      { data: '29/10/2026', valor: '5.3510' },
      { data: '30/10/2026', valor: '5.3620' },
    ],
    21619: [
      { data: '29/10/2026', valor: '5.9610' },
      { data: '30/10/2026', valor: '5.9740' },
    ],
    21623: [
      { data: '29/10/2026', valor: '7.1150' },
      { data: '30/10/2026', valor: '7.1290' },
    ],
  };
}

export function mockBcbFetch(mode = 'updated', options = {}) {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const seriesMap = options.seriesMap ?? defaultBcbMockSeries();

  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

    // Pass through loopback requests unless explicitly intercepted
    if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(url) && !options.interceptLocal) {
      return originalFetch(input, init);
    }

    if (url.startsWith('https://api.bcb.gov.br/')) {
      calls.push(url);
      if (typeof options.onBcbCall === 'function') {
        return options.onBcbCall(url, init, calls);
      }
      if (mode === 'offline') {
        throw new Error('Simulated BCB network outage');
      }
      if (mode === 'timeout') {
        throw Object.assign(new Error('Simulated BCB timeout'), { name: 'AbortError' });
      }
      if (mode === '502') {
        return new Response('Upstream unavailable', { status: 502 });
      }
      const match = url.match(/bcdata\.sgs\.(\d+)\/dados/);
      const seriesId = match ? Number(match[1]) : 1;
      if (mode === 'partial' && seriesId === 21619) {
        return new Response('EUR series unavailable', { status: 502 });
      }
      const payload = seriesMap[seriesId] ?? seriesMap[1];
      return Response.json(payload);
    }

    if (typeof options.onExternalFetch === 'function') {
      return options.onExternalFetch(url, init, originalFetch);
    }

    throw new Error(`Unexpected external fetch blocked by offline E2E guard: ${url}`);
  };

  return {
    calls,
    restore() {
      globalThis.fetch = originalFetch;
    },
  };
}

export async function importIsolatedWorker({ bundlePath, useDataUrl = false } = {}) {
  const target = bundlePath
    ? path.resolve(REPO_ROOT, bundlePath)
    : path.resolve(REPO_ROOT, 'worker/index.js');
  workerImportSeq += 1;
  if (useDataUrl) {
    const source = await fs.readFile(target, 'utf8');
    const tagged = `${source}\n// e2e-instance-${workerImportSeq}\n`;
    const dataUrl = `data:text/javascript;base64,${Buffer.from(tagged).toString('base64')}`;
    return import(dataUrl);
  }
  const fileUrl = `${pathToFileURL(target).href}?e2e=${workerImportSeq}-${Date.now()}`;
  return import(fileUrl);
}

export async function startIsolatedWorkerServer(envOverrides = {}, options = {}) {
  const workerMod = await importIsolatedWorker(options);
  const worker = workerMod.default;
  const maxBodyBytes = options.maxBodyBytes ?? 65536;

  const server = http.createServer(async (req, res) => {
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > maxBodyBytes) {
          res.writeHead(413);
          res.end('Too large');
          return;
        }
        chunks.push(chunk);
      }
      const method = req.method || 'GET';
      const url = new URL(req.url || '/', `http://127.0.0.1:${server.address().port}`);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
      }
      const request = new Request(url, {
        method,
        headers,
        ...(!['GET', 'HEAD'].includes(method) ? { body: Buffer.concat(chunks) } : {}),
      });
      const response = await worker.fetch(request, envOverrides);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body && method !== 'HEAD') {
        await pipeline(Readable.fromWeb(response.body), res);
      } else {
        res.end();
      }
    } catch (error) {
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const port = server.address().port;
  return {
    server,
    port,
    url: `http://127.0.0.1:${port}`,
    worker,
    workerModule: workerMod,
    async close() {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

// --- Exact BigDecimal HALF_UP 2dp engine matching java-risk/src/risklab/Exposure.java & Server.java ---

function parseDecimal(raw, { allowScientific = false } = {}) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 24) {
    throw new Error('Invalid decimal length');
  }
  const regex = allowScientific
    ? /^-?[0-9]+(\.[0-9]{1,8})?([eE][+-]?[0-9]{1,3})?$/
    : /^-?[0-9]+(\.[0-9]{1,8})?$/;
  if (!regex.test(raw)) {
    throw new Error(`Invalid decimal format: ${raw}`);
  }
  const [mantissa, expPart] = raw.split(/[eE]/);
  const exp = expPart ? Number(expPart) : 0;
  const neg = mantissa.startsWith('-');
  const unsigned = neg ? mantissa.slice(1) : mantissa;
  const [intPart, fracPart = ''] = unsigned.split('.');
  const digits = (intPart + fracPart).replace(/^0+(?=\d)/, '') || '0';
  let scale = fracPart.length - exp;
  let coeff = BigInt(digits);
  if (neg && coeff !== 0n) coeff = -coeff;
  if (scale < 0) {
    coeff *= 10n ** BigInt(-scale);
    scale = 0;
  }
  return { coeff, scale };
}

function alignDecimals(a, b) {
  const scale = Math.max(a.scale, b.scale);
  const ac = a.coeff * 10n ** BigInt(scale - a.scale);
  const bc = b.coeff * 10n ** BigInt(scale - b.scale);
  return { ac, bc, scale };
}

function addDec(a, b) {
  const { ac, bc, scale } = alignDecimals(a, b);
  return { coeff: ac + bc, scale };
}

function subDec(a, b) {
  const { ac, bc, scale } = alignDecimals(a, b);
  return { coeff: ac - bc, scale };
}

function mulDec(a, b) {
  return { coeff: a.coeff * b.coeff, scale: a.scale + b.scale };
}

function cmpDec(a, b) {
  const { ac, bc } = alignDecimals(a, b);
  return ac < bc ? -1 : ac > bc ? 1 : 0;
}

function scaleHalfUp2(dec) {
  if (dec.scale <= 2) {
    return { coeff: dec.coeff * 10n ** BigInt(2 - dec.scale), scale: 2 };
  }
  const div = 10n ** BigInt(dec.scale - 2);
  const neg = dec.coeff < 0n;
  const abs = neg ? -dec.coeff : dec.coeff;
  const q = abs / div;
  const r = abs % div;
  const rounded = r * 2n >= div ? q + 1n : q;
  return { coeff: neg && rounded !== 0n ? -rounded : rounded, scale: 2 };
}

function dec2ToNumber(dec2) {
  const neg = dec2.coeff < 0n;
  const abs = neg ? -dec2.coeff : dec2.coeff;
  const intPart = abs / 100n;
  const fracPart = String(abs % 100n).padStart(2, '0');
  return Number(`${neg ? '-' : ''}${intPart}.${fracPart}`);
}

export function calculateJavaCostSpec(body, options = {}) {
  if (!body) throw new Error('Empty form');
  const form = new Map();
  for (const entry of body.split('&')) {
    const idx = entry.indexOf('=');
    if (idx === -1) throw new Error('Invalid form');
    const rawKey = entry.slice(0, idx);
    const rawVal = entry.slice(idx + 1);
    const key = decodeURIComponent(rawKey.replaceAll('+', ' '));
    const val = decodeURIComponent(rawVal.replaceAll('+', ' '));
    if (form.has(key)) throw new Error('Duplicate field');
    form.set(key, val);
  }
  const currency = form.get('currency') ?? '';
  if (!['USD', 'EUR', 'GBP'].includes(currency)) {
    throw new Error('Invalid position identity');
  }
  const amount = parseDecimal(form.get('amount'), options);
  const referenceRate = parseDecimal(form.get('referenceRate'), options);
  const fixedFraction = parseDecimal(form.get('fixedFraction'), options);
  const fixedRate = parseDecimal(form.get('fixedRate'), options);
  const localCost = parseDecimal(form.get('localCost'), options);
  const shock = parseDecimal(form.get('shock'), options);

  const ZERO = { coeff: 0n, scale: 0 };
  const ONE = { coeff: 1n, scale: 0 };
  const NEG_ONE = { coeff: -1n, scale: 0 };

  for (const val of [amount, referenceRate, fixedFraction, fixedRate, localCost]) {
    if (cmpDec(val, ZERO) < 0) throw new Error('Negative input');
  }
  if (
    cmpDec(amount, ZERO) === 0 ||
    cmpDec(referenceRate, ZERO) === 0 ||
    cmpDec(fixedRate, ZERO) === 0 ||
    cmpDec(fixedFraction, ONE) > 0
  ) {
    throw new Error('Invalid amount, rate or coverage');
  }
  if (cmpDec(shock, NEG_ONE) <= 0 || cmpDec(shock, ONE) > 0) {
    throw new Error('Shock must be greater than -1 and at most 1');
  }

  const uncovered = subDec(ONE, fixedFraction);
  const fixed = mulDec(fixedFraction, fixedRate);
  const floating = mulDec(uncovered, referenceRate);
  const baseDec = scaleHalfUp2(addDec(mulDec(amount, addDec(fixed, floating)), localCost));
  const stressedFloating = mulDec(floating, addDec(ONE, shock));
  const stressedDec = scaleHalfUp2(
    addDec(mulDec(amount, addDec(fixed, stressedFloating)), localCost),
  );
  const impactDec = subDec(stressedDec, baseDec);

  return {
    engine: 'java-bigdecimal',
    baseline: dec2ToNumber(baseDec),
    stressed: dec2ToNumber(stressedDec),
    impact: dec2ToNumber(impactDec),
  };
}

export async function startMockJavaServer(options = {}) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', engine: 'java-bigdecimal' }));
      return;
    }
    if (urlPath === '/api/price') {
      const chunks = [];
      let total = 0;
      for await (const chunk of req) {
        total += chunk.length;
        if (total <= 4097) chunks.push(chunk);
      }
      const bodyBuffer = Buffer.concat(chunks);
      const bodyStr = bodyBuffer.toString('utf8');
      requests.push({
        method: req.method,
        contentType: req.headers['content-type'] ?? null,
        body: bodyStr,
      });

      let status = 200;
      let payload;
      try {
        if (req.method !== 'POST') {
          status = 405;
          payload = { error: 'POST required' };
        } else {
          const ct = req.headers['content-type'];
          if (!ct || !ct.startsWith('application/x-www-form-urlencoded')) {
            status = 415;
            payload = { error: 'Form encoding required' };
          } else if (bodyBuffer.length > 4096) {
            status = 400;
            payload = { error: 'Invalid costing input' };
          } else {
            payload = calculateJavaCostSpec(bodyStr, options);
          }
        }
      } catch {
        status = 400;
        payload = { error: 'Invalid costing input' };
      }

      res.writeHead(status, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      });
      res.end(JSON.stringify(payload));
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const port = server.address().port;
  return {
    server,
    port,
    url: `http://127.0.0.1:${port}`,
    requests,
    async close() {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

export async function waitForHttpOk(url, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (res.ok) return res;
      lastError = new Error(`HTTP ${res.status} at ${url}`);
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 75));
  }
  throw lastError ?? new Error(`Timed out waiting for ${url}`);
}

export async function killChildProcess(child) {
  if (!child || child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  const timer = setTimeout(() => {
    if (child.exitCode === null) child.kill('SIGKILL');
  }, 2000);
  timer.unref();
  await exited;
  clearTimeout(timer);
}

export async function compileAndStartJavaServer(tempDir) {
  const javaFiles = [
    'java-risk/src/risklab/Exposure.java',
    'java-risk/src/risklab/ForwardIllustration.java',
    'java-risk/src/risklab/Server.java',
  ].map((p) => path.resolve(REPO_ROOT, p));
  const compile = spawnSync('javac', ['-d', tempDir, ...javaFiles], {
    encoding: 'utf8',
    timeout: 15000,
    windowsHide: true,
  });
  assert.equal(compile.status, 0, `javac failed: ${compile.stderr}`);

  const port = await allocateFreePort();
  const child = spawn('java', ['-cp', tempDir, 'risklab.Server'], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const url = `http://127.0.0.1:${port}`;
  try {
    await waitForHttpOk(`${url}/health`, 8000);
  } catch (err) {
    await killChildProcess(child);
    throw err;
  }
  return {
    url,
    port,
    child,
    async close() {
      await killChildProcess(child);
    },
  };
}

/**
 * Enforces M1/M2/M3 interface contracts strictly under `--strict` (`RISKLAB_E2E_STRICT=1`).
 * Under default execution, verifies the contract if landed and emits a clear diagnostic if pending.
 */
export async function checkPendingContract(t, label, fn) {
  if (STRICT_CONTRACTS) {
    await fn();
    return true;
  }
  try {
    await fn();
    return true;
  } catch (err) {
    t.diagnostic(`Pending M1/M2/M3 contract (${label}): ${err.message} — enforced under --strict`);
    return false;
  }
}

export async function readJson(relPath) {
  const fullPath = path.resolve(REPO_ROOT, relPath);
  return JSON.parse(await fs.readFile(fullPath, 'utf8'));
}
