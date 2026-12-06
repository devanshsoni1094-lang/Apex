import { spawnSync } from 'node:child_process';
import path from 'node:path';

const hasDb = Boolean(
  process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL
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
  console.log('[build] Database URL detected — running idempotent migration & seed check...');
  const tsxBin = path.join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
  runNodeBin(tsxBin, ['scripts/migrate-and-seed.ts']);
} else {
  console.log('[build] No DATABASE_URL at build time — skipping pre-build migration (will auto-initialize on first request).');
}

console.log('[build] Running Next.js production build...');
const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
runNodeBin(nextBin, ['build']);
