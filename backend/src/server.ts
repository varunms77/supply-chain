import http from 'http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { connectDatabase, disconnectDatabase, getDatabaseMode } from './config/database';
import { initSocketServer } from './services/socketService';
import { seedDatabase } from './scripts/seedData';
import authRoutes from './routes/authRoutes';
import shipmentRoutes from './routes/shipmentRoutes';
import notificationRoutes from './routes/notificationRoutes';
import metaRoutes from './routes/metaRoutes';
import inventoryRoutes from './routes/inventoryRoutes';
import { errorHandler } from './middleware/errorHandler';
import { gpsSimulationService } from './services/gpsSimulationService';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      service: 'PaperFlow AI Control Tower API',
      dbMode: getDatabaseMode(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/shipments', shipmentRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/meta', metaRoutes);
  app.use('/api/inventory', inventoryRoutes);

  app.use((_req, res) => {
    res.status(404).json({ success: false, error: 'API route not found.' });
  });

  app.use(errorHandler);
  return app;
}

async function start() {
  await connectDatabase();
  const seedSummary = await seedDatabase();
  console.log('[Startup Seed]', seedSummary);

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  httpServer.listen(env.port, () => {
    console.log(
      `[PaperFlow AI Backend] Running on http://localhost:${env.port} (DB mode: ${getDatabaseMode()})`
    );
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    gpsSimulationService.stopAll();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await disconnectDatabase().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

if (require.main === module) {
  start().catch((err) => {
    console.error('[Fatal Startup Error]', err);
    process.exit(1);
  });
}
