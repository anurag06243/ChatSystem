import express, { type Express } from 'express';
import { buildContainer } from './container';
import { errorHandler } from './middlewares/errorHandler';
import { notFound } from './middlewares/notFound';
import { chatRoutes } from './routes/chatRoutes';
import { groupRoutes } from './routes/groupRoutes';
import { messageRoutes } from './routes/messageRoutes';
import { receiptRoutes } from './routes/receiptRoutes';
import { userRoutes } from './routes/userRoutes';
import type { AppDeps } from './types/deps';

export function createApp(deps: AppDeps): Express {
  const container = buildContainer(deps);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(userRoutes(container.userController));
  app.use(chatRoutes(container.chatController));
  app.use(groupRoutes(container.groupController));
  app.use(messageRoutes(container.messageController));
  app.use(receiptRoutes(container.receiptController));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
