import type { Request, Response } from 'express';
import type { MessageService } from '../services/messageService';
import type { ChatIdParams } from '../validation/chatSchemas';
import type { ListMessagesQuery, SendMessageBody } from '../validation/messageSchemas';

export class MessageController {
  constructor(private readonly messages: MessageService) {}

  send = async (_req: Request, res: Response): Promise<void> => {
    const { chatId } = res.locals.params as ChatIdParams;
    const { senderId, text } = res.locals.body as SendMessageBody;
    res.status(201).json(await this.messages.send(chatId, senderId, text));
  };

  list = async (_req: Request, res: Response): Promise<void> => {
    const { chatId } = res.locals.params as ChatIdParams;
    const { limit, before } = res.locals.query as ListMessagesQuery;
    res.json(await this.messages.list(chatId, limit, before));
  };
}
