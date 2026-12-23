import { ChatRepository, type ChatWithMembers } from '../src/repositories/chatRepository';
import { UserRepository } from '../src/repositories/userRepository';
import { ChatService, directKeyFor } from '../src/services/chatService';
import { UserService } from '../src/services/userService';
import { buildTestDeps } from './helpers/deps';
import { resetDb } from './helpers/db';

const { prisma } = buildTestDeps();

/** Simulates the race window: the first lookup misses a row another request just committed. */
class RacingChatRepository extends ChatRepository {
  private missedOnce = false;
  override async findByDirectKey(key: string): Promise<ChatWithMembers | null> {
    if (!this.missedOnce) {
      this.missedOnce = true;
      return null;
    }
    return super.findByDirectKey(key);
  }
}

beforeEach(() => resetDb(prisma));
afterAll(() => prisma.$disconnect());

it('returns the winning chat when the insert loses a race (unique violation)', async () => {
  const users = new UserRepository(prisma);
  const a = await users.create('A');
  const b = await users.create('B');
  const winner = await new ChatRepository(prisma).createDirect(directKeyFor(a.id, b.id), [a.id, b.id]);

  const service = new ChatService(new RacingChatRepository(prisma), new UserService(users));
  const result = await service.createOrGetDirect(b.id, a.id);

  expect(result).toEqual({ chatId: winner.id, created: false });
  expect(await prisma.chat.count()).toBe(1);
});
