import type { PrismaClient } from '@prisma/client';
import type { Firestore } from 'firebase-admin/firestore';

/** External resources the app needs; injected so tests can use their own. */
export interface AppDeps {
  prisma: PrismaClient;
  firestore: Firestore;
}
