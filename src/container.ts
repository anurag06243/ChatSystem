import { ChatController } from './controllers/chatController';
import { GroupController } from './controllers/groupController';
import { MessageController } from './controllers/messageController';
import { ReceiptController } from './controllers/receiptController';
import { UserController } from './controllers/userController';
import { ChatRepository } from './repositories/chatRepository';
import { MessageRepository } from './repositories/messageRepository';
import { ReceiptRepository } from './repositories/receiptRepository';
import { UserRepository } from './repositories/userRepository';
import { ChatService } from './services/chatService';
import { GroupService } from './services/groupService';
import { MessageService } from './services/messageService';
import { ReceiptService } from './services/receiptService';
import { UserService } from './services/userService';
import type { AppDeps } from './types/deps';

/** Wires repositories -> services -> controllers. The only place `new` is called for app classes. */
export function buildContainer(deps: AppDeps) {
  const userService = new UserService(new UserRepository(deps.prisma));
  const chatRepository = new ChatRepository(deps.prisma);
  const chatService = new ChatService(chatRepository, userService);
  const messageService = new MessageService(new MessageRepository(deps.firestore), chatService);
  const receiptRepository = new ReceiptRepository(deps.firestore);
  const receiptService = new ReceiptService(receiptRepository, chatService);
  const groupService = new GroupService(chatRepository, chatService, userService, receiptRepository);

  return {
    userController: new UserController(userService),
    chatController: new ChatController(chatService),
    groupController: new GroupController(groupService),
    messageController: new MessageController(messageService),
    receiptController: new ReceiptController(receiptService),
  };
}

export type Container = ReturnType<typeof buildContainer>;
