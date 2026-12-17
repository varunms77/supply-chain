import path from 'path';
import { Pool } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { env } from './env';
import { POSTGRES_SCHEMA_SQL } from '../db/schema';

let pgPool: Pool | null = null;
let pgliteClient: PGlite | null = null;
let activeDbMode: 'postgres' | 'pglite' = 'postgres';

export function getDatabaseMode(): 'postgres' | 'pglite' {
  return activeDbMode;
}

export async function query<T extends Record<string, any> = any>(
  sql: string,
  params: any[] = []
): Promise<{ rows: T[]; rowCount: number }> {
  if (pgPool) {
    const res = await pgPool.query<T>(sql, params);
    return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
  }
  if (pgliteClient) {
    const res = await pgliteClient.query<T>(sql, params);
    return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
  }
  throw new Error('PostgreSQL database is not connected.');
}

export async function execSql(sql: string): Promise<void> {
  if (pgPool) {
    await pgPool.query(sql);
    return;
  }
  if (pgliteClient) {
    await pgliteClient.exec(sql);
    return;
  }
  throw new Error('PostgreSQL database is not connected.');
}

export async function connectDatabase(): Promise<void> {
  const isSupabaseDb =
    env.databaseUrl.includes('supabase.co') ||
    env.databaseUrl.includes('supabase.com');

  const pool = new Pool({
    connectionString: env.databaseUrl,
    connectionTimeoutMillis: 4000,
    max: 15,
    ssl: isSupabaseDb ? { rejectUnauthorized: false } : undefined,
  });

  try {
    await pool.query('SELECT 1');
    pgPool = pool;
    activeDbMode = 'postgres';
    console.log(
      `[DB] Connected to PostgreSQL (${env.databaseUrl.replace(/\/\/.*@/, '//***@')})`
    );
  } catch (err) {
    await pool.end().catch(() => {});
    if (!env.useEmbeddedPgFallback) {
      throw err;
    }

    const isTest = env.nodeEnv === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
    const dataDir =
      !isTest && env.pgliteDataDir
        ? path.resolve(__dirname, '../..', env.pgliteDataDir)
        : undefined;

    console.warn(
      `[DB] External PostgreSQL unavailable (${(err as Error).message}). Starting embedded PGlite PostgreSQL engine${
        dataDir ? ` (${dataDir})` : ' (in-memory)'
      }...`
    );
    pgliteClient = dataDir ? new PGlite(dataDir) : new PGlite();
    await pgliteClient.waitReady;
    activeDbMode = 'pglite';
    console.log('[DB] Connected to embedded PostgreSQL (PGlite)');
  }

  await execSql(POSTGRES_SCHEMA_SQL);
}

export async function disconnectDatabase(): Promise<void> {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (pgliteClient) {
    await pgliteClient.close();
    pgliteClient = null;
  }
}
