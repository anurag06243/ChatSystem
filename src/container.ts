import { ChatController } from './controllers/chatController';
import { UserController } from './controllers/userController';
import { ChatRepository } from './repositories/chatRepository';
import { UserRepository } from './repositories/userRepository';
import { ChatService } from './services/chatService';
import { UserService } from './services/userService';
import type { AppDeps } from './types/deps';

/** Wires repositories -> services -> controllers. The only place `new` is called for app classes. */
export function buildContainer(deps: AppDeps) {
  const userService = new UserService(new UserRepository(deps.prisma));
  const chatService = new ChatService(new ChatRepository(deps.prisma), userService);

  return {
    userController: new UserController(userService),
    chatController: new ChatController(chatService),
  };
}

export type Container = ReturnType<typeof buildContainer>;
