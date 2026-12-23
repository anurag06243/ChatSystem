import { z } from 'zod';
import { uuid } from './common';

export const createChatBody = z.object({ userAId: uuid, userBId: uuid });
export type CreateChatBody = z.infer<typeof createChatBody>;

export const chatIdParams = z.object({ chatId: uuid });
export type ChatIdParams = z.infer<typeof chatIdParams>;
