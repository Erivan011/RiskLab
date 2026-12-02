import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import worker, { validateSeries, marketResponse, buildId } from "../worker/index.js";
const sample = [
  { data: "23/10/2026", valor: "5.1" },
  { data: "26/10/2026", valor: "5.2" },
];
test("Market API validates calendar dates, positivity and duplicates", () => {
  assert.equal(validateSeries(sample).at(-1).date, "2026-10-26");
  assert.throws(() =>
    validateSeries([{ data: "32/10/2026", valor: "5" }, sample[0]]),
  );
  assert.throws(() => validateSeries([sample[0], sample[0]]));
  assert.throws(() =>
    validateSeries([sample[0], { ...sample[1], valor: "-1" }]),
  );
});
test("Official-source refresh uses only fixed SGS endpoints and date filters", async () => {
  const urls = [];
  const r = await marketResponse(async (url) => {
    urls.push(String(url));
    return Response.json(sample);
  }, new Date("2026-10-27T12:00:00Z"));
  assert.equal(r.status, "updated");
  assert.equal(urls.length, 3);
  for (const url of urls) {
    assert.ok(url.startsWith("https://api.bcb.gov.br/dados/serie/bcdata.sgs."));
    assert.ok(url.includes("dataInicial="));
  }
  assert.ok(r.currencies.USD.points.at(-1).date <= "2026-10-27");
  assert.equal(r.currencies.USD.points.find(p=>p.date==="2026-10-26").value,5.2);
});
test("One failed provider response preserves explicit per-currency snapshot status", async () => {
  const r = await marketResponse(async (url) =>
    String(url).includes(".21619/")
      ? new Response("Unavailable", { status: 502 })
      : Response.json(sample),
  );
  assert.equal(r.status, "partial");
  assert.equal(r.currencies.EUR.status, "snapshot");
  assert.equal(r.currencies.USD.status, "updated");
});
test("Complete source outage keeps dated real snapshot and never labels it live", async () => {
  const r = await marketResponse(async () => {
    throw Error("offline");
  });
  assert.equal(r.status, "snapshot");
  assert.ok(r.currencies.USD.points.length > 30);
  const page = await worker.fetch(new Request("https://risklab.test/"));
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type"), /text\/html/);
  const missing = await worker.fetch(
    new Request("https://risklab.test/not-found"),
  );
  assert.equal(missing.status, 404);
  const post = await worker.fetch(
    new Request("https://risklab.test/api/market", { method: "POST" }),
  );
  assert.equal(post.status, 405);
});
test("Production route works when default cache access is forbidden and coalesces refreshes", async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "caches");
  let upstreamCalls = 0;
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    get() {
      throw Error("Default cache is forbidden");
    },
  });
  t.mock.method(globalThis, "fetch", async () => {
    upstreamCalls++;
    return Response.json(sample);
  });
  try {
    const [first, second] = await Promise.all([
      worker.fetch(new Request("https://risklab.test/api/market")),
      worker.fetch(new Request("https://risklab.test/api/market")),
    ]);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal((await first.json()).status, "updated");
    assert.equal(upstreamCalls, 3);
    const third = await worker.fetch(
      new Request("https://risklab.test/api/market"),
    );
    assert.equal(third.status, 200);
    assert.equal(upstreamCalls, 3);
  } finally {
    if (original) Object.defineProperty(globalThis, "caches", original);
    else delete globalThis.caches;
  }
});

test("Static HTML and versioned vs unversioned assets enforce Cache-Control, ETag, and X-RiskLab-Build", async () => {
  assert.ok(typeof buildId === "string" && buildId.length > 0);
  for (const route of ["/", "/terminal.html", "/editorial.html", "/analytics.html", "/data-explorer.html"]) {
    const res = await worker.fetch(new Request(`https://risklab.test${route}`));
    assert.equal(res.status, 200, route);
    assert.equal(res.headers.get("cache-control"), "no-cache", route);
    assert.match(res.headers.get("etag") || "", /^"[0-9a-f]{16}"$/, route);
    assert.equal(res.headers.get("x-risklab-build"), buildId, route);
  }

  const termRes = await worker.fetch(new Request("https://risklab.test/terminal.html"));
  const termHtml = await termRes.text();
  const jsMatch = termHtml.match(/src="(\/terminal-react\.mjs\?v=([0-9a-f]{8}))"/);
  assert.ok(jsMatch, "terminal.html must contain stamped terminal-react.mjs?v=<8hex>");

  const immutableRes = await worker.fetch(new Request(`https://risklab.test${jsMatch[1]}`));
  assert.equal(immutableRes.status, 200);
  assert.equal(immutableRes.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(immutableRes.headers.get("x-risklab-build"), buildId);
  const jsEtag = immutableRes.headers.get("etag");
  assert.match(jsEtag || "", /^"[0-9a-f]{16}"$/);

  const unversionedRes = await worker.fetch(new Request("https://risklab.test/terminal-react.mjs"));
  assert.equal(unversionedRes.status, 200);
  assert.equal(unversionedRes.headers.get("cache-control"), "no-cache");
  assert.equal(unversionedRes.headers.get("etag"), jsEtag);

  const wrongHashRes = await worker.fetch(new Request("https://risklab.test/terminal-react.mjs?v=00000000"));
  assert.equal(wrongHashRes.status, 200);
  assert.equal(wrongHashRes.headers.get("cache-control"), "no-cache");
});

test("If-None-Match returns 304 Not Modified for strong, weak, list, and wildcard validators", async () => {
  const first = await worker.fetch(new Request("https://risklab.test/terminal-react.css"));
  assert.equal(first.status, 200);
  const etag = first.headers.get("etag");
  assert.ok(etag);

  for (const headerValue of [etag, `W/${etag}`, `"stale", ${etag}`, "*"]) {
    const res = await worker.fetch(
      new Request("https://risklab.test/terminal-react.css", {
        headers: { "if-none-match": headerValue },
      }),
    );
    assert.equal(res.status, 304, headerValue);
    assert.equal(res.headers.get("etag"), etag, headerValue);
    assert.equal(res.headers.get("cache-control"), "no-cache", headerValue);
    assert.equal(res.headers.get("x-risklab-build"), buildId, headerValue);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff", headerValue);
    assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin", headerValue);
    assert.equal((await res.arrayBuffer()).byteLength, 0, headerValue);
  }

  const mismatch = await worker.fetch(
    new Request("https://risklab.test/terminal-react.css", {
      headers: { "if-none-match": '"0000000000000000"' },
    }),
  );
  assert.equal(mismatch.status, 200);
  assert.ok((await mismatch.arrayBuffer()).byteLength > 0);
});

test("GET/HEAD/POST /api/version and /healthz?probe=1 behave deterministically", async () => {
  const verGet = await worker.fetch(new Request("https://risklab.test/api/version"));
  assert.equal(verGet.status, 200);
  assert.equal(verGet.headers.get("cache-control"), "no-store");
  assert.equal(verGet.headers.get("x-risklab-build"), buildId);
  const verJson = await verGet.json();
  assert.equal(verJson.buildId, buildId);
  assert.ok(Number.isInteger(verJson.assetCount) && verJson.assetCount > 0);
  assert.equal(verJson.nodeVersion, process.version);

  const verHead = await worker.fetch(new Request("https://risklab.test/api/version", { method: "HEAD" }));
  assert.equal(verHead.status, 200);
  assert.equal(verHead.headers.get("x-risklab-build"), buildId);
  assert.equal((await verHead.arrayBuffer()).byteLength, 0);

  const verPost = await worker.fetch(new Request("https://risklab.test/api/version", { method: "POST" }));
  assert.equal(verPost.status, 405);
  assert.equal(verPost.headers.get("x-risklab-build"), buildId);

  const healthGet = await worker.fetch(new Request("https://risklab.test/healthz?probe=1"));
  assert.equal(healthGet.status, 200);
  assert.equal(healthGet.headers.get("cache-control"), "no-store");
  assert.equal(healthGet.headers.get("x-risklab-build"), buildId);
  assert.deepEqual(await healthGet.json(), { status: "ok" });

  const healthHead = await worker.fetch(new Request("https://risklab.test/healthz?probe=1", { method: "HEAD" }));
  assert.equal(healthHead.status, 200);
  assert.equal(healthHead.headers.get("x-risklab-build"), buildId);
  assert.equal((await healthHead.arrayBuffer()).byteLength, 0);
});

test("render-server.mjs /healthz?probe=1 supports GET and HEAD with build header", async (t) => {
  let port;
  try {
    port = await new Promise((resolve, reject) => {
      const srv = net.createServer();
      srv.unref();
      srv.on("error", reject);
      srv.listen(0, "127.0.0.1", () => {
        const addr = srv.address();
        const chosen = typeof addr === "object" && addr ? addr.port : 0;
        srv.close((err) => (err ? reject(err) : resolve(chosen)));
      });
    });
  } catch (err) {
    if (err && (err.code === "EACCES" || err.code === "EPERM")) {
      t.skip(`Loopback TCP listen blocked by sandbox (${err.code})`);
      return;
    }
    throw err;
  }

  const proc = spawn(process.execPath, ["scripts/render-server.mjs"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  try {
    let getRes = null;
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      if (proc.exitCode !== null) break;
      try {
        getRes = await fetch(`http://127.0.0.1:${port}/healthz?probe=1`);
        if (getRes.ok) break;
      } catch (err) {
        const code = err?.cause?.code || err?.code;
        if (code === "EACCES" || code === "EPERM") {
          t.skip(`Loopback TCP connect blocked by sandbox (${code})`);
          return;
        }
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(getRes && getRes.status === 200, "render-server /healthz?probe=1 should respond 200");
    assert.equal(getRes.headers.get("cache-control"), "no-store");
    assert.equal(getRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal(getRes.headers.get("x-risklab-build"), buildId);
    assert.equal(await getRes.text(), "ok");

    const headRes = await fetch(`http://127.0.0.1:${port}/healthz?probe=1`, { method: "HEAD" });
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers.get("x-risklab-build"), buildId);
    assert.equal((await headRes.arrayBuffer()).byteLength, 0);
  } finally {
    proc.kill();
    await new Promise((resolve) => proc.once("exit", resolve));
  }
});
