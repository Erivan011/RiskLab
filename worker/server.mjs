// Build prepends the versioned public assets. No user credentials or arbitrary upstream URLs.
export function validateSeries(raw) {
  if (!Array.isArray(raw) || raw.length < 2)
    throw Error("Resposta BCB inválida.");
  const rows = raw
    .map((r) => {
      if (!/^\d{2}\/\d{2}\/\d{4}$/.test(r.data))
        throw Error("Data BCB inválida.");
      const [d, m, y] = r.data.split("/");
      const date = `${y}-${m}-${d}`;
      if (
        new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)))
          .toISOString()
          .slice(0, 10) !== date
      )
        throw Error("Data BCB inexistente.");
      const value = Number(r.valor);
      if (!Number.isFinite(value) || value <= 0)
        throw Error("Cotação BCB inválida.");
      return { date, value };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  if (new Set(rows.map((r) => r.date)).size !== rows.length)
    throw Error("Datas duplicadas.");
  return rows;
}
export async function marketResponse(fetcher = fetch, now = new Date()) {
  const fallback = JSON.parse(ASSETS["/market-snapshot.json"].body);
  const iso = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(now),
    [y, m, d] = iso.split("-");
  const end = `${d}/${m}/${y}`;
  for (const currency of Object.values(fallback.currencies)) currency.points = currency.points.filter(point => point.date <= iso);
  const series = [
    ["USD", 1],
    ["EUR", 21619],
    ["GBP", 21623],
  ];
  const output = await Promise.all(
    series.map(async ([symbol, id]) => {
      try {
        const cached = fallback.currencies[symbol].points;
        const last = cached.at(-1).date;
        const startYear = Math.max(Number(last.slice(0, 4)), Number(y) - 2);
        const from = `01/01/${startYear}`;
        const url =
          `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${id}/dados?` +
          new URLSearchParams({
            formato: "json",
            dataInicial: from,
            dataFinal: end,
          });
        const response = await fetcher(url, {
          signal: AbortSignal.timeout(20000),
          headers: { accept: "application/json" },
        });
        if (!response.ok) throw Error("Fonte indisponível.");
        const received = validateSeries(await response.json()).filter(point => point.date <= iso);
        if (!received.length) throw Error("Sem observações válidas.");
        const merged = new Map(cached.map((p) => [p.date, p]));
        for (const point of received) merged.set(point.date, point);
        const points = [...merged.values()]
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(-800);
        return [
          symbol,
          { points, source: "BCB / SGS", series: id, status: "updated" },
        ];
      } catch {
        return [symbol, { ...fallback.currencies[symbol], status: "snapshot" }];
      }
    }),
  );
  const currencies = Object.fromEntries(output),
    fresh = output.filter(([, v]) => v.status === "updated").length;
  return {
    provider: "Banco Central do Brasil / SGS",
    frequency: "daily_reference",
    checkedAt: now.toISOString(),
    status: fresh === 3 ? "updated" : fresh ? "partial" : "snapshot",
    currencies,
  };
}
// Isolate-local, best-effort cache of public rates. The hosting runtime does not
// grant access to Cloudflare's default Cache API; do not touch that capability.
let memoryMarket = null;
let memoryExpiresAt = 0;
let pendingMarket = null;
async function currentMarket() {
  if (memoryMarket && Date.now() < memoryExpiresAt) return memoryMarket;
  if (!pendingMarket) {
    pendingMarket = marketResponse()
      .then((data) => {
        memoryMarket = data;
        memoryExpiresAt = Date.now() + 15 * 60 * 1000;
        return data;
      })
      .finally(() => {
        pendingMarket = null;
      });
  }
  return pendingMarket;
}
const RISKLAB_BUILD = typeof BUILD_ID !== "undefined" ? BUILD_ID : "dev";
export const buildId = RISKLAB_BUILD;
function etagMatches(ifNoneMatch, assetEtag) {
  if (!ifNoneMatch || !assetEtag) return false;
  const header = ifNoneMatch.trim();
  if (header === "*") return true;
  const normalize = (tag) => tag.trim().replace(/^W\//, "");
  const expected = normalize(assetEtag);
  return header.split(",").some((candidate) => normalize(candidate) === expected);
}
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/java/price") {
      if (request.method !== "POST") return new Response("POST required", { status: 405, headers: { "x-risklab-build": RISKLAB_BUILD } });
      const origin = env?.JAVA_RISK_ORIGIN;
      if (!origin || !/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin)) return Response.json({ error: "Java API not configured" }, { status: 503, headers: { "x-risklab-build": RISKLAB_BUILD } });
      if (Number(request.headers.get("content-length") || 0) > 4096) return new Response("Too large", { status: 413, headers: { "x-risklab-build": RISKLAB_BUILD } });
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.length > 4096) return new Response("Too large", { status: 413, headers: { "x-risklab-build": RISKLAB_BUILD } });
      try {
        const upstream = await fetch(origin + "/api/price", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: bytes, signal: AbortSignal.timeout(18000), redirect: "error" });
        if (!upstream.ok) return Response.json({ error: "Java API rejected input" }, { status: upstream.status === 400 ? 400 : 502, headers: { "x-risklab-build": RISKLAB_BUILD } });
        const data = await upstream.json();
        if (data.engine !== "java-bigdecimal" || ![data.baseline, data.stressed, data.impact].every(Number.isFinite)) throw Error("Invalid upstream");
        return Response.json(data, { headers: { "cache-control": "no-store", "x-risklab-build": RISKLAB_BUILD } });
      } catch {
        return Response.json({ error: "Java API unavailable" }, { status: 502, headers: { "x-risklab-build": RISKLAB_BUILD } });
      }
    }
    if (!["GET", "HEAD"].includes(request.method))
      return new Response("Método não permitido", { status: 405, headers: { "x-risklab-build": RISKLAB_BUILD } });
    if (url.pathname === "/healthz") {
      return new Response(
        request.method === "HEAD" ? null : JSON.stringify({ status: "ok" }),
        {
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
            "x-risklab-build": RISKLAB_BUILD,
          },
        },
      );
    }
    if (url.pathname === "/api/version") {
      const payload = {
        buildId: RISKLAB_BUILD,
        assetCount: Object.keys(ASSETS).length,
        nodeVersion: typeof process !== "undefined" && process?.version ? process.version : null,
      };
      return new Response(
        request.method === "HEAD" ? null : JSON.stringify(payload),
        {
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
            "x-risklab-build": RISKLAB_BUILD,
          },
        },
      );
    }
    if (url.pathname === "/api/market") {
      const data = await currentMarket();
      return new Response(
        request.method === "HEAD" ? null : JSON.stringify(data),
        {
          headers: {
            "content-type": "application/json",
            "cache-control": "public, max-age=900",
            "x-content-type-options": "nosniff",
            "x-risklab-build": RISKLAB_BUILD,
          },
        },
      );
    }
    const path = ["/", "/index.html"].includes(url.pathname) ? "/terminal.html" : url.pathname;
    const asset = ASSETS[path];
    if (!asset) return new Response("Não encontrado", { status: 404, headers: { "x-risklab-build": RISKLAB_BUILD } });
    const isHtml = path.endsWith(".html");
    const isImmutable = !isHtml && Boolean(asset.hash) && url.searchParams.get("v") === asset.hash;
    const headers = {
      "content-type": asset.type,
      "cache-control": isImmutable ? "public, max-age=31536000, immutable" : "no-cache",
      ...(asset.etag ? { etag: asset.etag } : {}),
      "x-risklab-build": RISKLAB_BUILD,
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
    };
    if (asset.etag && etagMatches(request.headers.get("if-none-match"), asset.etag)) {
      return new Response(null, { status: 304, headers });
    }
    const body = asset.encoding === "base64"
      ? Uint8Array.from(atob(asset.body), character => character.charCodeAt(0))
      : asset.body;
    return new Response(request.method === "HEAD" ? null : body, { headers });
  },
};
