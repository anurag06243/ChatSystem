import { Router } from 'express';
import type { MessageController } from '../controllers/messageController';
import { validate } from '../middlewares/validate';
import { chatIdParams } from '../validation/chatSchemas';
import { listMessagesQuery, sendMessageBody } from '../validation/messageSchemas';

export function messageRoutes(controller: MessageController): Router {
  const router = Router();
  router.post(
    '/chat/:chatId/message/send',
    validate({ params: chatIdParams, body: sendMessageBody }),
    controller.send,
  );
  router.get('/chat/:chatId/messages', validate({ params: chatIdParams, query: listMessagesQuery }), controller.list);
  return router;
}
