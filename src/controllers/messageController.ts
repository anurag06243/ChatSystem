import type { Request, Response } from 'express';
import type { MessageService } from '../services/messageService';
import type { ChatIdParams } from '../validation/chatSchemas';
import type {
  DeleteMessageBody,
  EditMessageBody,
  ListMessagesQuery,
  MessageParams,
  SendMessageBody,
} from '../validation/messageSchemas';

export class MessageController {
  constructor(private readonly messages: MessageService) {}

  send = async (_req: Request, res: Response): Promise<void> => {
    const { chatId } = res.locals.params as ChatIdParams;
    const { senderId, text } = res.locals.body as SendMessageBody;
    res.status(201).json(await this.messages.send(chatId, senderId, text));
  };

  edit = async (_req: Request, res: Response): Promise<void> => {
    const { chatId, messageId } = res.locals.params as MessageParams;
    const { userId, text } = res.locals.body as EditMessageBody;
    res.json(await this.messages.edit(chatId, messageId, userId, text));
  };

  remove = async (_req: Request, res: Response): Promise<void> => {
    const { chatId, messageId } = res.locals.params as MessageParams;
    const { userId } = res.locals.body as DeleteMessageBody;
    res.json(await this.messages.remove(chatId, messageId, userId));
  };

  list = async (_req: Request, res: Response): Promise<void> => {
    const { chatId } = res.locals.params as ChatIdParams;
    const { limit, before } = res.locals.query as ListMessagesQuery;
    res.json(await this.messages.list(chatId, limit, before));
  };
}
