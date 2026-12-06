import { getConnectionString, getDbExecutor } from '../src/lib/db/client';
import { initializeDatabaseWithExecutor } from '../src/lib/db/init';

async function main() {
  const conn = getConnectionString();
  if (!conn) {
    console.log('[db:init] Skipping build-time migration: DATABASE_URL is not set yet.');
    console.log('[db:init] Runtime initialization will run automatically on first request.');
    return;
  }

  console.log('[db:init] Connecting to PostgreSQL to verify schema migrations and safe seeding...');
  const exec = getDbExecutor();
  const result = await initializeDatabaseWithExecutor(exec);
  console.log(
    `[db:init] Complete (seeded=${result.seeded}, initializedAt=${result.initializedAt}).`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error('[db:init] Error during schema migration / seed:', err);
  process.exit(1);
});
