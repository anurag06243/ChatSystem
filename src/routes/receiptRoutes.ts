import { Router } from 'express';
import type { ReceiptController } from '../controllers/receiptController';
import { validate } from '../middlewares/validate';
import { chatIdParams } from '../validation/chatSchemas';
import { lastSeenBody, markReadBody, messageParams } from '../validation/messageSchemas';

export function receiptRoutes(controller: ReceiptController): Router {
  const router = Router();
  router.post(
    '/chat/:chatId/message/:messageId/read',
    validate({ params: messageParams, body: markReadBody }),
    controller.markRead,
  );
  router.post('/chat/:chatId/lastseen', validate({ params: chatIdParams, body: lastSeenBody }), controller.updateLastSeen);
  return router;
}
