import { testDatabaseUrl } from './helpers/testDbUrl';

it('derives the test DB from DATABASE_URL, keeping credentials and params', () => {
  expect(testDatabaseUrl({ DATABASE_URL: 'postgresql://me:secret@db:6543/chat?schema=public' })).toBe(
    'postgresql://me:secret@db:6543/chat_test?schema=public',
  );
});

it('prefers TEST_DATABASE_URL when set', () => {
  expect(testDatabaseUrl({ DATABASE_URL: 'postgresql://a@h/x', TEST_DATABASE_URL: 'postgresql://b@h/y' })).toBe(
    'postgresql://b@h/y',
  );
});
