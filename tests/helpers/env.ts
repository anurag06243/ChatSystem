import dotenv from 'dotenv';

dotenv.config();
// Tests run against a separate database so dev data is never wiped.
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://postgres:postgres@localhost:5432/chat_app_test?schema=public';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_PROJECT_ID ??= 'demo-chat';
