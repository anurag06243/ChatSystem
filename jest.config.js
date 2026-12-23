/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  setupFiles: ['<rootDir>/tests/helpers/env.ts'],
  testTimeout: 20000,
  // Test files share one Postgres DB and one Firestore emulator: run serially.
  maxWorkers: 1,
};
