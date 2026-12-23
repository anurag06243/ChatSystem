import { createApp } from './app';
import { loadEnv } from './config/env';
import { createFirestore } from './db/firestore';
import { createPrisma } from './db/prisma';

async function main(): Promise<void> {
  const env = loadEnv();
  const prisma = createPrisma(env.DATABASE_URL);
  await prisma.$connect();
  const firestore = createFirestore(env.FIREBASE_PROJECT_ID);

  const app = createApp({ prisma, firestore });
  const server = app.listen(env.PORT, () => {
    console.log(`Chat backend listening on http://localhost:${env.PORT}`);
  });

  const shutdown = (signal: string): void => {
    console.log(`${signal} received, shutting down`);
    server.close(() => {
      void prisma.$disconnect().finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err: unknown) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
