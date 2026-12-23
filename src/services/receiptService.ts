import { NotFoundError } from '../errors/AppError';
import type { ReceiptRepository } from '../repositories/receiptRepository';
import type { LastSeenDto, ReadReceiptDto } from '../types/domain';
import type { ChatService } from './chatService';

export class ReceiptService {
  constructor(
    private readonly receipts: ReceiptRepository,
    private readonly chats: ChatService,
  ) {}

  async markRead(chatId: string, messageId: string, userId: string): Promise<ReadReceiptDto> {
    await this.chats.assertMember(chatId, userId);
    const receipt = await this.receipts.markRead(chatId, messageId, userId);
    if (!receipt) throw new NotFoundError(`Message ${messageId} not found in chat ${chatId}`);
    return receipt;
  }

  async updateLastSeen(chatId: string, userId: string, messageId: string): Promise<LastSeenDto> {
    await this.chats.assertMember(chatId, userId);
    const lastSeen = await this.receipts.updateLastSeen(chatId, userId, messageId);
    if (!lastSeen) throw new NotFoundError(`Message ${messageId} not found in chat ${chatId}`);
    return lastSeen;
  }
}
