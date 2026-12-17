import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

const cwdEnv = path.resolve(process.cwd(), '.env');
const localEnv = path.resolve(__dirname, '../../.env');
dotenv.config({ path: fs.existsSync(cwdEnv) ? cwdEnv : localEnv });

export const env = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl:
    process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/paperflow_ai',
  supabaseUrl:
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  supabasePublishableKey:
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    '',
  useEmbeddedPgFallback: process.env.USE_EMBEDDED_PG_FALLBACK !== 'false',
  pgliteDataDir: process.env.PGLITE_DATA_DIR || '',
  jwtSecret: process.env.JWT_SECRET || 'paperflow-ai-dunder-mifflin-dev-secret-key-2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  atRiskThresholdMinutes: parseInt(process.env.AT_RISK_THRESHOLD_MINUTES || '30', 10),
  delayThresholdMinutes: parseInt(process.env.DELAY_THRESHOLD_MINUTES || '0', 10),
  simulationDefaultIntervalMs: parseInt(process.env.SIMULATION_DEFAULT_INTERVAL_MS || '2500', 10),
  osrmBaseUrl: process.env.OSRM_BASE_URL || '',
  mlServiceUrl: process.env.ML_SERVICE_URL || 'http://127.0.0.1:8001',
};
