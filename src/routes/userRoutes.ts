import { Router } from 'express';
import type { UserController } from '../controllers/userController';
import { validate } from '../middlewares/validate';
import { createUserBody } from '../validation/userSchemas';

export function userRoutes(controller: UserController): Router {
  const router = Router();
  router.post('/users', validate({ body: createUserBody }), controller.create);
  return router;
}
