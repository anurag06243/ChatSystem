import { BadRequestError, ForbiddenError, NotFoundError } from '../errors/AppError';
import { isUniqueViolation, type ChatRepository, type ChatWithMembers } from '../repositories/chatRepository';
import type { ChatDetailsDto, ChatDto } from '../types/domain';
import type { UserService } from './userService';

/** Same pair in any order -> same key, so the DB unique index dedupes 1:1 chats. */
export function directKeyFor(userAId: string, userBId: string): string {
  return [userAId, userBId].sort().join(':');
}

function toChatDto(chat: ChatWithMembers): ChatDto {
  return {
    chatId: chat.id,
    type: chat.type,
    name: chat.name,
    memberIds: chat.members.map((m) => m.userId).sort(),
    createdAt: chat.createdAt.toISOString(),
  };
}

export function toChatDetailsDto(chat: ChatWithMembers): ChatDetailsDto {
  const members = [...chat.members].sort(
    (a, b) => a.joinedAt.getTime() - b.joinedAt.getTime() || a.userId.localeCompare(b.userId),
  );
  return {
    chatId: chat.id,
    type: chat.type,
    name: chat.name,
    createdAt: chat.createdAt.toISOString(),
    members: members.map((m) => ({ userId: m.userId, role: m.role, joinedAt: m.joinedAt.toISOString() })),
  };
}

export class ChatService {
  constructor(
    private readonly chats: ChatRepository,
    private readonly users: UserService,
  ) {}

  /**
   * Create-or-get a 1:1 chat. Race-safe: if two requests insert at once,
   * the loser hits the unique constraint and reads the winner's row.
   */
  async createOrGetDirect(userAId: string, userBId: string): Promise<{ chatId: string; created: boolean }> {
    if (userAId === userBId) throw new BadRequestError('A chat needs two different users');
    await this.users.assertExist([userAId, userBId]);

    const key = directKeyFor(userAId, userBId);
    const existing = await this.chats.findByDirectKey(key);
    if (existing) return { chatId: existing.id, created: false };

    try {
      const chat = await this.chats.createDirect(key, [userAId, userBId]);
      return { chatId: chat.id, created: true };
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const winner = await this.chats.findByDirectKey(key);
      if (!winner) throw err;
      return { chatId: winner.id, created: false };
    }
  }

  async listForUser(userId: string): Promise<ChatDto[]> {
    await this.users.assertExist([userId]);
    const chats = await this.chats.listForUser(userId);
    return chats.map(toChatDto);
  }

  async getDetails(chatId: string): Promise<ChatDetailsDto> {
    return toChatDetailsDto(await this.assertExists(chatId));
  }

  async assertExists(chatId: string): Promise<ChatWithMembers> {
    const chat = await this.chats.findById(chatId);
    if (!chat) throw new NotFoundError(`Chat ${chatId} not found`);
    return chat;
  }

  /** 404 if the chat is missing, 403 if the user is not one of its members. */
  async assertMember(chatId: string, userId: string): Promise<void> {
    const chat = await this.assertExists(chatId);
    if (!chat.members.some((m) => m.userId === userId)) {
      throw new ForbiddenError(`User ${userId} is not a member of chat ${chatId}`);
    }
  }
}
