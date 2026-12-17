import mongoose from 'mongoose';
import { env } from './env';

let memoryServerInstance: { stop: () => Promise<boolean | void>; getUri: () => string } | null = null;
let activeDbMode: 'external' | 'memory' = 'external';

export function getDatabaseMode(): 'external' | 'memory' {
  return activeDbMode;
}

export async function connectDatabase(): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true);

  try {
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 3000,
    });
    activeDbMode = 'external';
    console.log(`[DB] Connected to MongoDB at ${env.mongodbUri.replace(/\/\/.*@/, '//***@')}`);
    return mongoose;
  } catch (primaryErr) {
    if (!env.useInMemoryDbFallback) {
      throw primaryErr;
    }
    console.warn(
      `[DB] Primary MongoDB unavailable (${(primaryErr as Error).message}). Starting MongoMemoryServer for local MongoDB persistence...`
    );
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const instance = await MongoMemoryServer.create({
      instance: {
        dbName: 'paperflow_ai',
      },
    });
    memoryServerInstance = instance;
    const memUri = instance.getUri();
    await mongoose.connect(memUri);
    activeDbMode = 'memory';
    console.log(`[DB] Connected to embedded MongoDB instance (${memUri})`);
    return mongoose;
  }
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  if (memoryServerInstance) {
    await memoryServerInstance.stop();
    memoryServerInstance = null;
  }
}
