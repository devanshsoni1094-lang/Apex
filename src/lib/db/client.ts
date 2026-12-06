import { Pool, type PoolClient, type QueryResultRow } from 'pg';

export interface QueryResult<T> {
  rows: T[];
  rowCount: number;
}

export interface SqlExecutor {
  query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[]
  ): Promise<QueryResult<T>>;
  withTransaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
}

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super(
      'No PostgreSQL connection variable was found. Connect Neon / Supabase / Postgres in Vercel Storage (or set DATABASE_URL in .env.local) and redeploy.'
    );
    this.name = 'DatabaseNotConfiguredError';
  }
}

const PRIORITY_ENV_KEYS = [
  'DATABASE_URL',
  'POSTGRES_URL',
  'POSTGRES_PRISMA_URL',
  'DATABASE_URL_UNPOOLED',
  'POSTGRES_URL_NON_POOLING',
  'NEON_DATABASE_URL',
  'SUPABASE_POSTGRES_URL',
  'SUPABASE_DB_URL',
  'POSTGRESQL_URL',
] as const;

const PREFIXED_KEY_PATTERN =
  /^(.*_)?(DATABASE_URL|POSTGRES_URL|POSTGRES_PRISMA_URL|DATABASE_URL_UNPOOLED|POSTGRES_URL_NON_POOLING|POSTGRESQL_URL|DB_URL)$/i;

function isPostgresUrl(val: string | undefined): val is string {
  if (!val) return false;
  const trimmed = val.trim();
  return trimmed.startsWith('postgres://') || trimmed.startsWith('postgresql://');
}

export function resolvePostgresConnection(): {
  url: string | null;
  envKey: string | null;
} {
  for (const key of PRIORITY_ENV_KEYS) {
    const val = process.env[key];
    if (isPostgresUrl(val)) {
      return { url: val.trim(), envKey: key };
    }
  }

  // Support custom Vercel Marketplace / Storage prefixes (e.g., STORAGE_DATABASE_URL, APEX_POSTGRES_URL, NEON_DATABASE_URL)
  const sortedKeys = Object.keys(process.env).sort();
  for (const key of sortedKeys) {
    if (PREFIXED_KEY_PATTERN.test(key)) {
      const val = process.env[key];
      if (isPostgresUrl(val)) {
        return { url: val.trim(), envKey: key };
      }
    }
  }

  // Last-resort scan for any PostgreSQL URI env variable
  for (const key of sortedKeys) {
    const val = process.env[key];
    if (isPostgresUrl(val)) {
      return { url: val.trim(), envKey: key };
    }
  }

  return { url: null, envKey: null };
}

export function getConnectionString(): string | null {
  return resolvePostgresConnection().url;
}

declare global {
  // eslint-disable-next-line no-var
  var __apexBlastPgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __apexBlastPoolUrl: string | undefined;
}

function createPgPool(connectionString: string): Pool {
  const isLocal =
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1') ||
    connectionString.includes('sslmode=disable');

  return new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 10000,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
}

export function getPgPool(): Pool {
  const conn = getConnectionString();
  if (!conn) {
    throw new DatabaseNotConfiguredError();
  }
  if (!global.__apexBlastPgPool || global.__apexBlastPoolUrl !== conn) {
    global.__apexBlastPgPool = createPgPool(conn);
    global.__apexBlastPoolUrl = conn;
  }
  return global.__apexBlastPgPool;
}

function wrapClient(client: PoolClient): SqlExecutor {
  const exec: SqlExecutor = {
    async query<T extends QueryResultRow = QueryResultRow>(
      sql: string,
      params?: unknown[]
    ): Promise<QueryResult<T>> {
      const res = await client.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
    },
    async withTransaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
      return fn(exec);
    },
  };
  return exec;
}

export function getDbExecutor(): SqlExecutor {
  const pool = getPgPool();
  return {
    async query<T extends QueryResultRow = QueryResultRow>(
      sql: string,
      params?: unknown[]
    ): Promise<QueryResult<T>> {
      const res = await pool.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
    },
    async withTransaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(wrapClient(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };
}
