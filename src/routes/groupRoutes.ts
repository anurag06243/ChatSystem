import { Router } from 'express';
import type { GroupController } from '../controllers/groupController';
import { validate } from '../middlewares/validate';
import { chatIdParams } from '../validation/chatSchemas';
import { addMembersBody, createGroupBody, leaveBody, memberActionBody, renameBody } from '../validation/groupSchemas';

export function groupRoutes(controller: GroupController): Router {
  const router = Router();
  router.post('/chat/group/create', validate({ body: createGroupBody }), controller.create);
  router.post('/chat/:chatId/members/add', validate({ params: chatIdParams, body: addMembersBody }), controller.addMembers);
  router.post(
    '/chat/:chatId/members/remove',
    validate({ params: chatIdParams, body: memberActionBody }),
    controller.removeMember,
  );
  router.post('/chat/:chatId/leave', validate({ params: chatIdParams, body: leaveBody }), controller.leave);
  router.post('/chat/:chatId/rename', validate({ params: chatIdParams, body: renameBody }), controller.rename);
  router.post('/chat/:chatId/admins', validate({ params: chatIdParams, body: memberActionBody }), controller.promote);
  return router;
}
