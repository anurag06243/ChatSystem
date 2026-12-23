import { ChatController } from './controllers/chatController';
import { MessageController } from './controllers/messageController';
import { ReceiptController } from './controllers/receiptController';
import { UserController } from './controllers/userController';
import { ChatRepository } from './repositories/chatRepository';
import { MessageRepository } from './repositories/messageRepository';
import { ReceiptRepository } from './repositories/receiptRepository';
import { UserRepository } from './repositories/userRepository';
import { ChatService } from './services/chatService';
import { MessageService } from './services/messageService';
import { ReceiptService } from './services/receiptService';
import { UserService } from './services/userService';
import type { AppDeps } from './types/deps';

/** Wires repositories -> services -> controllers. The only place `new` is called for app classes. */
export function buildContainer(deps: AppDeps) {
  const userService = new UserService(new UserRepository(deps.prisma));
  const chatService = new ChatService(new ChatRepository(deps.prisma), userService);
  const messageService = new MessageService(new MessageRepository(deps.firestore), chatService);
  const receiptService = new ReceiptService(new ReceiptRepository(deps.firestore), chatService);

  return {
    userController: new UserController(userService),
    chatController: new ChatController(chatService),
    messageController: new MessageController(messageService),
    receiptController: new ReceiptController(receiptService),
  };
}

export type Container = ReturnType<typeof buildContainer>;
