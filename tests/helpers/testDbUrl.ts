/** Test DB = the .env database with "_test" appended, so it shares credentials but never touches dev data. */
export function testDatabaseUrl(env: NodeJS.ProcessEnv): string {
  if (env.TEST_DATABASE_URL) return env.TEST_DATABASE_URL;
  const base = env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/chat_app?schema=public';
  const url = new URL(base);
  url.pathname = `${url.pathname.replace(/_test$/, '')}_test`;
  return url.toString();
}
