import type { Request, Response } from 'express';
import type { UserService } from '../services/userService';
import type { CreateUserBody } from '../validation/userSchemas';

export class UserController {
  constructor(private readonly users: UserService) {}

  create = async (_req: Request, res: Response): Promise<void> => {
    const { name } = res.locals.body as CreateUserBody;
    res.status(201).json(await this.users.create(name));
  };
}
