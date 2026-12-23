import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

/**
 * With FIRESTORE_EMULATOR_HOST set, firebase-admin talks to the local
 * emulator and needs no credentials. Without it, it uses
 * GOOGLE_APPLICATION_CREDENTIALS (real project).
 */
export function createFirestore(projectId: string): Firestore {
  const app: App = getApps()[0] ?? initializeApp({ projectId });
  return getFirestore(app);
}
