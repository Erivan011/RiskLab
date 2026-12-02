import "./build-analytics.mjs";
import "./build-editorial.mjs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const sha256Hex = (bytes) => createHash("sha256").update(bytes).digest("hex");

// Idempotently stamp cache-busting hashes on web/data-explorer.html
const dataExplorerPath = path.join(root, "web", "data-explorer.html");
const dataExplorerRaw = await readFile(dataExplorerPath, "utf8");
const [edCssRaw, deCssRaw, deJsRaw] = await Promise.all([
  readFile(path.join(root, "web", "editorial.css")),
  readFile(path.join(root, "web", "data-explorer.css")),
  readFile(path.join(root, "web", "data-explorer.mjs")),
]);
const explorerHashes = {
  "editorial.css": sha256Hex(edCssRaw).slice(0, 8),
  "data-explorer.css": sha256Hex(deCssRaw).slice(0, 8),
  "data-explorer.mjs": sha256Hex(deJsRaw).slice(0, 8),
};
const dataExplorerStamped = dataExplorerRaw.replace(
  /(href|src)="\.\/(editorial\.css|data-explorer\.css|data-explorer\.mjs)(?:\?v=[0-9a-f]{8})?"/g,
  (_, attr, file) => `${attr}="./${file}?v=${explorerHashes[file]}"`,
);
if (dataExplorerStamped !== dataExplorerRaw) {
  await writeFile(dataExplorerPath, dataExplorerStamped);
}

const assets = {};
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
};
for (const entry of await readdir(path.join(root, "web"), { withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const name = entry.name;
  const extension = path.extname(name);
  if (!types[extension]) continue;
  const raw = await readFile(path.join(root, "web", name));
  const fullHex = sha256Hex(raw);
  assets["/" + name] = {
    type: types[extension],
    hash: fullHex.slice(0, 8),
    etag: `"${fullHex.slice(0, 16)}"`,
    body: extension === ".png" ? raw.toString("base64") : raw.toString("utf8"),
    ...(extension === ".png" ? { encoding: "base64" } : {}),
  };
}

const server = await readFile(path.join(root, "worker/server.mjs"), "utf8");
const buildHash = createHash("sha256");
for (const key of Object.keys(assets).sort()) {
  buildHash.update(key);
  buildHash.update("\0");
  buildHash.update(assets[key].etag);
  buildHash.update("\0");
}
buildHash.update(server);
const contentDigest = buildHash.digest("hex").slice(0, 12);

let gitSha = null;
const envCommit = (process.env.RENDER_GIT_COMMIT || "").trim();
if (/^[0-9a-f]{7,40}$/i.test(envCommit)) {
  gitSha = envCommit.slice(0, 8).toLowerCase();
} else {
  try {
    const out = execFileSync("git", ["rev-parse", "--short=8", "HEAD"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (/^[0-9a-f]{7,12}$/i.test(out)) gitSha = out.slice(0, 8).toLowerCase();
  } catch {
    gitSha = null;
  }
}
const BUILD_ID = gitSha ? `${gitSha}-${contentDigest.slice(0, 8)}` : `build-${contentDigest}`;

await mkdir("worker", { recursive: true });
await writeFile(
  "worker/index.js",
  "const ASSETS = " + JSON.stringify(assets) + ";\nconst BUILD_ID = " + JSON.stringify(BUILD_ID) + ";\n" + server,
);
await rm("dist", { recursive: true, force: true });
await mkdir("dist/server", { recursive: true });
await mkdir("dist/.openai", { recursive: true });
await writeFile("dist/server/index.js", await readFile("worker/index.js"));
await writeFile(
  "dist/.openai/hosting.json",
  await readFile(".openai/hosting.json"),
);
console.log(
  "Built ESM Worker (" +
    BUILD_ID +
    ") with " +
    Object.keys(assets).length +
    " versioned assets and market API.",
);
