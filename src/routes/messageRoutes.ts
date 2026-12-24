import { Router } from 'express';
import type { MessageController } from '../controllers/messageController';
import { validate } from '../middlewares/validate';
import { chatIdParams } from '../validation/chatSchemas';
import {
  deleteMessageBody,
  editMessageBody,
  listMessagesQuery,
  messageParams,
  sendMessageBody,
} from '../validation/messageSchemas';

export function messageRoutes(controller: MessageController): Router {
  const router = Router();
  router.post(
    '/chat/:chatId/message/send',
    validate({ params: chatIdParams, body: sendMessageBody }),
    controller.send,
  );
  router.post(
    '/chat/:chatId/message/:messageId/edit',
    validate({ params: messageParams, body: editMessageBody }),
    controller.edit,
  );
  router.post(
    '/chat/:chatId/message/:messageId/delete',
    validate({ params: messageParams, body: deleteMessageBody }),
    controller.remove,
  );
  router.get('/chat/:chatId/messages', validate({ params: chatIdParams, query: listMessagesQuery }), controller.list);
  return router;
}
