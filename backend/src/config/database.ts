import fs from 'fs';
import os from 'os';
import path from 'path';
import { Pool } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { env } from './env';
import { POSTGRES_SCHEMA_SQL } from '../db/schema';

let pgPool: Pool | null = null;
let pgliteClient: PGlite | null = null;
let activeDbMode: 'postgres' | 'pglite' = 'postgres';
let pgliteMutex: Promise<any> = Promise.resolve();

export function getDatabaseMode(): 'postgres' | 'pglite' {
  return activeDbMode;
}

function withPgLiteLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = pgliteMutex.then(fn, fn);
  pgliteMutex = next.catch(() => undefined);
  return next;
}

function resolvePgLiteDataDir(): string | undefined {
  const isTest = env.nodeEnv === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
  if (isTest) return undefined;

  if (env.pgliteDataDir) {
    const resolved = path.isAbsolute(env.pgliteDataDir)
      ? env.pgliteDataDir
      : path.resolve(__dirname, '../..', env.pgliteDataDir);
    // Avoid OneDrive-synced paths because OneDrive file locking corrupts PGlite pg_toast/WAL files
    if (!resolved.toLowerCase().includes('onedrive')) {
      return resolved;
    }
  }

  return path.join(os.tmpdir(), 'paperflow-ai-pglite');
}

function isToastOrStorageCorruption(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('missing chunk number') ||
    msg.includes('pg_toast') ||
    msg.includes('unexpected chunk number') ||
    msg.includes('could not open file')
  );
}

async function openAndVerifyPgLite(dataDir?: string): Promise<PGlite> {
  const initClient = async (dir?: string) => {
    if (dir) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const client = dir ? new PGlite(dir) : new PGlite();
    await client.waitReady;
    await client.exec(POSTGRES_SCHEMA_SQL);
    // Probe TOASTed JSONB columns to catch any corrupted pg_toast chunks at startup
    await client.query(
      'SELECT id, shipment_id, route, status_history, location_history FROM shipments LIMIT 100'
    );
    return client;
  };

  try {
    return await initClient(dataDir);
  } catch (err) {
    if (dataDir && isToastOrStorageCorruption(err)) {
      console.warn(
        `[DB] Detected PGlite storage/TOAST corruption (${(err as Error).message}). Recreating clean PGlite store at ${dataDir}...`
      );
      fs.rmSync(dataDir, { recursive: true, force: true });
      return await initClient(dataDir);
    }
    throw err;
  }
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
    const client = pgliteClient;
    return withPgLiteLock(async () => {
      const res = await client.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    });
  }
  throw new Error('PostgreSQL database is not connected.');
}

export async function execSql(sql: string): Promise<void> {
  if (pgPool) {
    await pgPool.query(sql);
    return;
  }
  if (pgliteClient) {
    const client = pgliteClient;
    return withPgLiteLock(async () => {
      await client.exec(sql);
    });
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
    await execSql(POSTGRES_SCHEMA_SQL);
  } catch (err) {
    await pool.end().catch(() => {});
    if (!env.useEmbeddedPgFallback) {
      throw err;
    }

    const dataDir = resolvePgLiteDataDir();
    console.warn(
      `[DB] External PostgreSQL unavailable (${(err as Error).message}). Starting embedded PGlite PostgreSQL engine${
        dataDir ? ` (${dataDir})` : ' (in-memory)'
      }...`
    );
    pgliteClient = await openAndVerifyPgLite(dataDir);
    activeDbMode = 'pglite';
    console.log('[DB] Connected to embedded PostgreSQL (PGlite)');
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (pgliteClient) {
    const client = pgliteClient;
    pgliteClient = null;
    await withPgLiteLock(async () => {
      await client.close();
    });
  }
}
