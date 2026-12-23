import { UserController } from './controllers/userController';
import { UserRepository } from './repositories/userRepository';
import { UserService } from './services/userService';
import type { AppDeps } from './types/deps';

/** Wires repositories -> services -> controllers. The only place `new` is called for app classes. */
export function buildContainer(deps: AppDeps) {
  const userRepository = new UserRepository(deps.prisma);
  const userService = new UserService(userRepository);

  return {
    userController: new UserController(userService),
  };
}

export type Container = ReturnType<typeof buildContainer>;
