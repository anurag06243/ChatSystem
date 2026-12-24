import { BadRequestError, ForbiddenError, NotFoundError } from '../errors/AppError';
import type { MessageRepository, MessageWriteResult } from '../repositories/messageRepository';
import type { MessageDto } from '../types/domain';
import type { ChatService } from './chatService';

export class MessageService {
  constructor(
    private readonly messages: MessageRepository,
    private readonly chats: ChatService,
  ) {}

  async send(chatId: string, senderId: string, text: string): Promise<MessageDto> {
    await this.chats.assertMember(chatId, senderId);
    return this.messages.create(chatId, senderId, text);
  }

  async edit(chatId: string, messageId: string, userId: string, text: string): Promise<MessageDto> {
    await this.chats.assertMember(chatId, userId);
    return unwrap(await this.messages.edit(chatId, messageId, userId, text), chatId, messageId);
  }

  /** The sender may delete their own message; a group admin may delete any message in the group. */
  async remove(chatId: string, messageId: string, userId: string): Promise<MessageDto> {
    const chat = await this.chats.assertExists(chatId);
    const member = chat.members.find((m) => m.userId === userId);
    if (!member) throw new ForbiddenError(`User ${userId} is not a member of chat ${chatId}`);
    const isGroupAdmin = chat.type === 'GROUP' && member.role === 'ADMIN';
    return unwrap(await this.messages.softDelete(chatId, messageId, userId, isGroupAdmin), chatId, messageId);
  }

  async list(chatId: string, limit: number, beforeId?: string): Promise<MessageDto[]> {
    await this.chats.assertExists(chatId);
    if (!beforeId) return this.messages.listLatest(chatId, limit);
    const before = await this.messages.findSnapshot(chatId, beforeId);
    if (!before) throw new NotFoundError(`Message ${beforeId} not found in chat ${chatId}`);
    return this.messages.listLatest(chatId, limit, before);
  }
}

function unwrap(result: MessageWriteResult, chatId: string, messageId: string): MessageDto {
  if (result.ok) return result.message;
  switch (result.reason) {
    case 'NOT_FOUND':
      throw new NotFoundError(`Message ${messageId} not found in chat ${chatId}`);
    case 'NOT_SENDER':
      throw new ForbiddenError('Only the sender can change this message');
    case 'DELETED':
      throw new BadRequestError('A deleted message cannot be edited');
  }
}
