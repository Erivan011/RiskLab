import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const e2eDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(e2eDir, '../..');
const args = process.argv.slice(2);
const strict = args.includes('--strict');
const extraArgs = args.filter((a) => a !== '--strict');

const testFiles = fs
  .readdirSync(e2eDir)
  .filter((name) => name.endsWith('.test.mjs'))
  .sort()
  .map((name) => path.join(e2eDir, name));

if (testFiles.length === 0) {
  console.error('No E2E test files found in tests/e2e.');
  process.exit(1);
}

const env = {
  ...process.env,
  ...(strict ? { RISKLAB_E2E_STRICT: '1' } : {}),
};

const result = spawnSync(
  process.execPath,
  ['--test', ...extraArgs, ...testFiles],
  {
    cwd: repoRoot,
    env,
    stdio: 'inherit',
  },
);

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
