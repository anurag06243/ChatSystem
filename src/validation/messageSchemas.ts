import { z } from 'zod';
import { uuid } from './common';

/** Firestore doc ids: no slashes, bounded length, and not Firestore-reserved (`__name__`-style). */
export const messageId = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{1,128}$/, 'must be a valid message id')
  .refine((id) => !/^__.*__$/.test(id), 'must be a valid message id');

const messageText = z.string().trim().min(1, 'text is required').max(4000, 'text must be at most 4000 characters');

export const sendMessageBody = z.object({ senderId: uuid, text: messageText });
export type SendMessageBody = z.infer<typeof sendMessageBody>;

export const listMessagesQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: messageId.optional(),
});
export type ListMessagesQuery = z.infer<typeof listMessagesQuery>;

export const messageParams = z.object({ chatId: uuid, messageId });
export type MessageParams = z.infer<typeof messageParams>;

export const markReadBody = z.object({ userId: uuid });
export type MarkReadBody = z.infer<typeof markReadBody>;

export const editMessageBody = z.object({ userId: uuid, text: messageText });
export type EditMessageBody = z.infer<typeof editMessageBody>;

export const deleteMessageBody = z.object({ userId: uuid });
export type DeleteMessageBody = z.infer<typeof deleteMessageBody>;

export const lastSeenBody = z.object({ userId: uuid, messageId });
export type LastSeenBody = z.infer<typeof lastSeenBody>;
