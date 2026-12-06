import { spawnSync } from 'node:child_process';
import path from 'node:path';

const hasDb = Object.values(process.env).some(
  (v) =>
    typeof v === 'string' &&
    (v.trim().startsWith('postgres://') || v.trim().startsWith('postgresql://'))
);

function runNodeBin(binRelativePath, args) {
  const res = spawnSync(process.execPath, [binRelativePath, ...args], {
    stdio: 'inherit',
    env: process.env,
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

if (hasDb) {
  console.log('[build] PostgreSQL URL detected — running idempotent migration & seed check...');
  const tsxBin = path.join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
  runNodeBin(tsxBin, ['scripts/migrate-and-seed.ts']);
} else {
  console.log('[build] No PostgreSQL connection env var at build time — skipping pre-build migration (will auto-initialize on first request).');
}

console.log('[build] Running Next.js production build...');
const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
runNodeBin(nextBin, ['build']);
