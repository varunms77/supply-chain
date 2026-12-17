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
let activePgLiteDir: string | undefined;
let pgliteMutex: Promise<any> = Promise.resolve();
let isRecoveringPgLite = false;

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
    msg.includes('could not open file') ||
    msg.includes('base/1/')
  );
}

const PROBE_TABLES = [
  'SELECT id FROM users LIMIT 1',
  'SELECT id FROM suppliers LIMIT 1',
  'SELECT id FROM warehouses LIMIT 1',
  'SELECT id FROM vehicles LIMIT 1',
  'SELECT id FROM drivers LIMIT 1',
  'SELECT id, shipment_id, route, status_history, location_history FROM shipments LIMIT 100',
  'SELECT id FROM notifications LIMIT 10',
  'SELECT id, supplier_ids FROM inventory_items LIMIT 20',
  'SELECT id FROM inventory_transactions LIMIT 20',
  'SELECT id FROM demand_history LIMIT 20',
  'SELECT id, daily_series FROM stock_forecasts LIMIT 20',
  'SELECT id, supplier_evaluation FROM reorder_recommendations LIMIT 20',
  'SELECT id FROM stock_alerts LIMIT 20',
  'SELECT id FROM replenishment_requests LIMIT 20',
];

async function openAndVerifyPgLite(dataDir?: string): Promise<PGlite> {
  const initClient = async (dir?: string) => {
    if (dir) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const client = dir ? new PGlite(dir) : new PGlite();
    try {
      await client.waitReady;
      await client.exec(POSTGRES_SCHEMA_SQL);
      for (const probeSql of PROBE_TABLES) {
        await client.query(probeSql);
      }
      return client;
    } catch (err) {
      await client.close().catch(() => {});
      throw err;
    }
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

let reseedPromise: Promise<void> | null = null;

async function recoverPgLiteStoreUnsafe(err: unknown): Promise<void> {
  console.warn(
    `[DB] Runtime PGlite storage error (${(err as Error)?.message || err}). Recreating clean PGlite store...`
  );
  if (pgliteClient) {
    const old = pgliteClient;
    pgliteClient = null;
    await old.close().catch(() => {});
  }
  if (activePgLiteDir) {
    fs.rmSync(activePgLiteDir, { recursive: true, force: true });
  }
  pgliteClient = await openAndVerifyPgLite(activePgLiteDir);
}

async function ensureSeededAfterRecovery(): Promise<void> {
  if (reseedPromise) {
    return reseedPromise;
  }
  reseedPromise = (async () => {
    isRecoveringPgLite = true;
    try {
      const { seedDatabase } = await import('../scripts/seedData');
      await seedDatabase({ forceReset: false });
    } finally {
      isRecoveringPgLite = false;
      reseedPromise = null;
    }
  })();
  return reseedPromise;
}

export async function query<T extends Record<string, any> = any>(
  sql: string,
  params: any[] = [],
  attempt = 0
): Promise<{ rows: T[]; rowCount: number }> {
  if (pgPool) {
    const res = await pgPool.query<T>(sql, params);
    return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
  }
  if (pgliteClient) {
    let recovered = false;
    const result = await withPgLiteLock(async () => {
      const client = pgliteClient;
      if (!client) {
        throw new Error('PostgreSQL database is not connected.');
      }
      try {
        const res = await client.query<T>(sql, params);
        return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
      } catch (err) {
        if (attempt === 0 && !isRecoveringPgLite && isToastOrStorageCorruption(err)) {
          await recoverPgLiteStoreUnsafe(err);
          recovered = true;
          return null;
        }
        throw err;
      }
    });

    if (recovered) {
      await ensureSeededAfterRecovery();
      return query<T>(sql, params, attempt + 1);
    }
    if (result) {
      return result;
    }
  }
  throw new Error('PostgreSQL database is not connected.');
}

export async function execSql(sql: string, attempt = 0): Promise<void> {
  if (pgPool) {
    await pgPool.query(sql);
    return;
  }
  if (pgliteClient) {
    let recovered = false;
    await withPgLiteLock(async () => {
      const client = pgliteClient;
      if (!client) {
        throw new Error('PostgreSQL database is not connected.');
      }
      try {
        await client.exec(sql);
      } catch (err) {
        if (attempt === 0 && !isRecoveringPgLite && isToastOrStorageCorruption(err)) {
          await recoverPgLiteStoreUnsafe(err);
          recovered = true;
          return;
        }
        throw err;
      }
    });

    if (recovered) {
      await ensureSeededAfterRecovery();
      return execSql(sql, attempt + 1);
    }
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
    await execSql(POSTGRES_SCHEMA_SQL);
  } catch (err) {
    await pool.end().catch(() => {});
    if (!env.useEmbeddedPgFallback) {
      throw err;
    }

    const dataDir = resolvePgLiteDataDir();
    activePgLiteDir = dataDir;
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
