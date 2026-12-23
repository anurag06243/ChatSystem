import { z } from 'zod';
import { uuid } from './common';

export const createUserBody = z.object({
  name: z.string().trim().min(1, 'name is required').max(100),
});
export type CreateUserBody = z.infer<typeof createUserBody>;

export const userIdParams = z.object({ userId: uuid });
export type UserIdParams = z.infer<typeof userIdParams>;
