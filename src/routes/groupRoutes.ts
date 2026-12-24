import { Router } from 'express';
import type { GroupController } from '../controllers/groupController';
import { validate } from '../middlewares/validate';
import { createGroupBody } from '../validation/groupSchemas';

export function groupRoutes(controller: GroupController): Router {
  const router = Router();
  router.post('/chat/group/create', validate({ body: createGroupBody }), controller.create);
  return router;
}
