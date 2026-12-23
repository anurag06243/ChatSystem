import dotenv from 'dotenv';
import { testDatabaseUrl } from './testDbUrl';

dotenv.config({ quiet: true });
// Tests run against "<your db>_test" so dev data is never wiped.
process.env.DATABASE_URL = testDatabaseUrl(process.env);
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_PROJECT_ID ??= 'demo-chat';
