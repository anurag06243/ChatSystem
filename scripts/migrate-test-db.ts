/** Creates/migrates the test database derived from .env (see tests/helpers/testDbUrl.ts). */
import { execSync } from 'node:child_process';
import dotenv from 'dotenv';
import { testDatabaseUrl } from '../tests/helpers/testDbUrl';

dotenv.config({ quiet: true });
const url = testDatabaseUrl(process.env);
console.log(`Migrating test database "${new URL(url).pathname.slice(1)}"`);
execSync('npx prisma migrate deploy', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url } });
