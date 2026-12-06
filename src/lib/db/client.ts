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
      'PostgreSQL connection string is not configured. Set DATABASE_URL (or POSTGRES_URL) in environment variables.'
    );
    this.name = 'DatabaseNotConfiguredError';
  }
}

export function getConnectionString(): string | null {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    null
  );
}

declare global {
  // eslint-disable-next-line no-var
  var __apexBlastPgPool: Pool | undefined;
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
  if (!global.__apexBlastPgPool) {
    global.__apexBlastPgPool = createPgPool(conn);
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
