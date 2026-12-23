import { NotFoundError } from '../errors/AppError';
import type { MessageRepository } from '../repositories/messageRepository';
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

  async list(chatId: string, limit: number, beforeId?: string): Promise<MessageDto[]> {
    await this.chats.assertExists(chatId);
    if (!beforeId) return this.messages.listLatest(chatId, limit);
    const before = await this.messages.findSnapshot(chatId, beforeId);
    if (!before) throw new NotFoundError(`Message ${beforeId} not found in chat ${chatId}`);
    return this.messages.listLatest(chatId, limit, before);
  }
}
