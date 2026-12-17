import http from 'http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { connectDatabase, getDatabaseMode } from './config/database';
import { initSocketServer } from './services/socketService';
import { seedDatabase } from './scripts/seedData';
import authRoutes from './routes/authRoutes';
import shipmentRoutes from './routes/shipmentRoutes';
import notificationRoutes from './routes/notificationRoutes';
import metaRoutes from './routes/metaRoutes';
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

  const shutdown = () => {
    gpsSimulationService.stopAll();
    httpServer.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (require.main === module) {
  start().catch((err) => {
    console.error('[Fatal Startup Error]', err);
    process.exit(1);
  });
}
