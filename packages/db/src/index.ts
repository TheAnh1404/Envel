import pg from 'pg';

const { Pool } = pg;

export type PoolClient = pg.PoolClient;

let sharedPool: pg.Pool | null = null;

function shouldUseSsl(url: string): boolean {
  if (url.includes('sslmode=disable')) return false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === 'postgres' || host === 'db' || host === 'host.docker.internal') {
      return false;
    }
    return true;
  } catch {
    return !url.includes('localhost') && !url.includes('127.0.0.1');
  }
}

export function getPool(connectionString?: string): pg.Pool {
  if (!sharedPool) {
    const url = connectionString ?? process.env.DATABASE_URL;
    if (!url) {
      throw new Error('DATABASE_URL environment variable is not configured');
    }
    sharedPool = new Pool({
      connectionString: url,
      ssl: shouldUseSsl(url) ? { rejectUnauthorized: false } : false,
      max: Number(process.env.DB_POOL_MAX || 12),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
    });
  }
  return sharedPool;
}

/**
 * Executes a callback inside a transaction with Row-Level Security tenant scoping:
 * SET LOCAL app.current_workspace_id = '<workspaceId>'
 */
export async function withTenant<T>(
  pool: pg.Pool,
  workspaceId: string,
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_workspace_id', $1, true)`, [workspaceId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (sharedPool) {
    await sharedPool.end();
    sharedPool = null;
  }
}
