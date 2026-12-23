import type { PrismaClient } from '@prisma/client';

/** Empties all relational tables between tests (test DB only). */
export async function resetDb(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE chat_members, chats, users RESTART IDENTITY CASCADE');
}
