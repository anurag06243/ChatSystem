import type { AppDeps } from '../../src/types/deps';
import { createFirestore } from '../../src/db/firestore';
import { createPrisma } from '../../src/db/prisma';

let deps: AppDeps | undefined;

/** One shared Prisma + Firestore per test file (env set in tests/helpers/env.ts). */
export function buildTestDeps(): AppDeps {
  deps ??= {
    prisma: createPrisma(process.env.DATABASE_URL as string),
    firestore: createFirestore(process.env.FIREBASE_PROJECT_ID as string),
  };
  return deps;
}
