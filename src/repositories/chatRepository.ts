import { Prisma, type MemberRole, type PrismaClient } from '@prisma/client';

const withMembers = {
  members: { select: { userId: true, role: true, joinedAt: true } },
} satisfies Prisma.ChatInclude;
export type ChatWithMembers = Prisma.ChatGetPayload<{ include: typeof withMembers }>;

export class ChatRepository {
  constructor(private readonly prisma: PrismaClient) {}

  findById(chatId: string): Promise<ChatWithMembers | null> {
    return this.prisma.chat.findUnique({ where: { id: chatId }, include: withMembers });
  }

  findByDirectKey(directKey: string): Promise<ChatWithMembers | null> {
    return this.prisma.chat.findUnique({ where: { directKey }, include: withMembers });
  }

  /** Inserts the chat and both memberships atomically. Throws P2002 if directKey already exists. */
  createDirect(directKey: string, userIds: [string, string]): Promise<ChatWithMembers> {
    return this.prisma.chat.create({
      data: {
        type: 'DIRECT',
        directKey,
        members: { create: userIds.map((userId) => ({ userId })) },
      },
      include: withMembers,
    });
  }

  /** Creates the group and all memberships in one transaction; the creator is the first admin. */
  createGroup(name: string, creatorId: string, memberIds: string[]): Promise<ChatWithMembers> {
    return this.prisma.chat.create({
      data: {
        type: 'GROUP',
        name,
        members: {
          create: [
            { userId: creatorId, role: 'ADMIN' },
            ...memberIds.map((userId) => ({ userId, role: 'MEMBER' as const })),
          ],
        },
      },
      include: withMembers,
    });
  }

  /**
   * Adds members unless the group would exceed `maxMembers`. Returns false (and adds nobody) if it would.
   * The chat row is locked so concurrent adds cannot overshoot the limit.
   */
  addMembersWithinLimit(chatId: string, userIds: string[], maxMembers: number): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM chats WHERE id = ${chatId}::uuid FOR UPDATE`;
      const existing = await tx.chatMember.findMany({ where: { chatId }, select: { userId: true } });
      const current = new Set(existing.map((m) => m.userId));
      const toAdd = userIds.filter((id) => !current.has(id));
      if (current.size + toAdd.length > maxMembers) return false;
      await tx.chatMember.createMany({ data: toAdd.map((userId) => ({ chatId, userId })), skipDuplicates: true });
      return true;
    });
  }

  /**
   * Removes a member. If that leaves the group without an admin, the longest-standing
   * member (earliest joinedAt, then userId) is promoted in the same transaction.
   */
  removeMemberEnsuringAdmin(chatId: string, userId: string): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM chats WHERE id = ${chatId}::uuid FOR UPDATE`;
      await tx.chatMember.delete({ where: { chatId_userId: { chatId, userId } } });
      const admins = await tx.chatMember.count({ where: { chatId, role: 'ADMIN' } });
      if (admins > 0) return;
      const next = await tx.chatMember.findFirst({
        where: { chatId },
        orderBy: [{ joinedAt: 'asc' }, { userId: 'asc' }],
      });
      if (next) {
        await tx.chatMember.update({ where: { chatId_userId: { chatId, userId: next.userId } }, data: { role: 'ADMIN' } });
      }
    });
  }

  async rename(chatId: string, name: string): Promise<void> {
    await this.prisma.chat.update({ where: { id: chatId }, data: { name } });
  }

  async setRole(chatId: string, userId: string, role: MemberRole): Promise<void> {
    await this.prisma.chatMember.update({ where: { chatId_userId: { chatId, userId } }, data: { role } });
  }

  listForUser(userId: string): Promise<ChatWithMembers[]> {
    return this.prisma.chat.findMany({
      where: { members: { some: { userId } } },
      include: withMembers,
      orderBy: { createdAt: 'desc' },
    });
  }
}

export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}
