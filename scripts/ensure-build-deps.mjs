import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// The existing Render build command is `npm run build`. Install the lockfile
// when build dependencies are absent or package-lock.json has changed.
const REQUIRED_DEPS = [
  'react',
  'react-dom',
  'lucide-react',
  'recharts',
  'vite',
  'tailwindcss',
  '@tailwindcss/postcss',
];
const LOCK_HASH_PATH = 'node_modules/.risklab-lock-hash';

const lockHash = createHash('sha256').update(readFileSync('package-lock.json')).digest('hex');

let depsOk = true;
try {
  for (const name of REQUIRED_DEPS) import.meta.resolve(name);
} catch {
  depsOk = false;
}

let hashMatches = false;
try {
  hashMatches = readFileSync(LOCK_HASH_PATH, 'utf8').trim() === lockHash;
} catch {
  hashMatches = false;
}

if (!depsOk || !hashMatches) {
  const result = process.env.npm_execpath
    ? spawnSync(process.execPath, [process.env.npm_execpath, 'ci', '--include=dev'], { stdio: 'inherit' })
    : process.platform === 'win32'
      ? spawnSync('npm ci --include=dev', { stdio: 'inherit', shell: true })
      : spawnSync('npm', ['ci', '--include=dev'], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
  mkdirSync('node_modules', { recursive: true });
  writeFileSync(LOCK_HASH_PATH, lockHash);
}
