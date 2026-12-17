import { connectDatabase, disconnectDatabase } from '../config/database';
import { seedDatabase } from './seedData';

async function run() {
  await connectDatabase();
  const result = await seedDatabase({ forceReset: process.argv.includes('--reset') });
  console.log('[Seed]', result);
  await disconnectDatabase();
}

run().catch((err) => {
  console.error('[Seed Failed]', err);
  process.exit(1);
});
