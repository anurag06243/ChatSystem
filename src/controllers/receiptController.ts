import type { Request, Response } from 'express';
import type { ReceiptService } from '../services/receiptService';
import type { ChatIdParams } from '../validation/chatSchemas';
import type { LastSeenBody, MarkReadBody, MessageParams } from '../validation/messageSchemas';

export class ReceiptController {
  constructor(private readonly receipts: ReceiptService) {}

  markRead = async (_req: Request, res: Response): Promise<void> => {
    const { chatId, messageId } = res.locals.params as MessageParams;
    const { userId } = res.locals.body as MarkReadBody;
    res.json(await this.receipts.markRead(chatId, messageId, userId));
  };

  updateLastSeen = async (_req: Request, res: Response): Promise<void> => {
    const { chatId } = res.locals.params as ChatIdParams;
    const { userId, messageId } = res.locals.body as LastSeenBody;
    res.json(await this.receipts.updateLastSeen(chatId, userId, messageId));
  };
}
