import type { Request, Response } from 'express';
import type { ChatService } from '../services/chatService';
import type { CreateChatBody } from '../validation/chatSchemas';
import type { UserIdParams } from '../validation/userSchemas';

export class ChatController {
  constructor(private readonly chats: ChatService) {}

  createOrGet = async (_req: Request, res: Response): Promise<void> => {
    const { userAId, userBId } = res.locals.body as CreateChatBody;
    const { chatId, created } = await this.chats.createOrGetDirect(userAId, userBId);
    res.status(created ? 201 : 200).json({ chatId });
  };

  listForUser = async (_req: Request, res: Response): Promise<void> => {
    const { userId } = res.locals.params as UserIdParams;
    res.json(await this.chats.listForUser(userId));
  };
}
