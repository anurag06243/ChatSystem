import { Prisma, type PrismaClient } from '@prisma/client';

const withMembers = { members: { select: { userId: true } } } satisfies Prisma.ChatInclude;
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

  async isMember(chatId: string, userId: string): Promise<boolean> {
    const row = await this.prisma.chatMember.findUnique({ where: { chatId_userId: { chatId, userId } } });
    return row !== null;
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
