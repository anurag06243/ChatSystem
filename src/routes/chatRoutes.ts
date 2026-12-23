import { Router } from 'express';
import type { ChatController } from '../controllers/chatController';
import { validate } from '../middlewares/validate';
import { createChatBody } from '../validation/chatSchemas';
import { userIdParams } from '../validation/userSchemas';

export function chatRoutes(controller: ChatController): Router {
  const router = Router();
  router.post('/chat/create', validate({ body: createChatBody }), controller.createOrGet);
  router.get('/user/:userId/chats', validate({ params: userIdParams }), controller.listForUser);
  return router;
}
