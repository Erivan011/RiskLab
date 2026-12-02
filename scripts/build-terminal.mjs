import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'vite';

const VITE_OUTPUT_RE = /^terminal-react(?:-[^.]+)?\.(?:mjs|css|js|map)$/;

await rm('web/terminal.html', { force: true });
await mkdir('web', { recursive: true });
for (const entry of await readdir('web', { withFileTypes: true })) {
  if (entry.isFile() && VITE_OUTPUT_RE.test(entry.name)) {
    await rm(path.join('web', entry.name), { force: true });
  }
}

await build({ root: 'frontend', configFile: 'frontend/vite.config.mjs' });

const hashes = new Map();
for (const entry of await readdir('web/react-build', { withFileTypes: true })) {
  if (entry.name === 'index.html') continue;
  if (!entry.isFile()) {
    throw new Error(`Unexpected non-file entry in web/react-build: ${entry.name}`);
  }
  const bytes = await readFile(path.join('web/react-build', entry.name));
  hashes.set(entry.name, createHash('sha256').update(bytes).digest('hex').slice(0, 8));
  await writeFile(path.join('web', entry.name), bytes);
}

const rawHtml = await readFile('web/react-build/index.html', 'utf8');
const stampedHtml = rawHtml.replace(
  /(src|href)="\/([^"?]+)(?:\?v=[0-9a-f]{8})?"/g,
  (full, attr, file) => (hashes.has(file) ? `${attr}="/${file}?v=${hashes.get(file)}"` : full),
);
await writeFile('web/terminal.html', stampedHtml);
await rm('web/react-build', { recursive: true, force: true });
