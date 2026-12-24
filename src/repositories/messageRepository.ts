import {
  FieldPath,
  FieldValue,
  Timestamp,
  type DocumentSnapshot,
  type Firestore,
} from 'firebase-admin/firestore';
import type { MessageDto } from '../types/domain';
import { paths } from './firestorePaths';

/** Shape stored in Firestore at chats/{chatId}/messages/{messageId}. */
interface MessageDoc {
  senderId: string;
  text: string;
  createdAt: Timestamp;
  readBy: Record<string, Timestamp>;
  editedAt?: Timestamp;
  deletedAt?: Timestamp;
}

/** Outcome of a guarded write; the service turns the failures into HTTP errors. */
export type MessageWriteResult =
  | { ok: true; message: MessageDto }
  | { ok: false; reason: 'NOT_FOUND' | 'NOT_SENDER' | 'DELETED' };

export function toMessageDto(chatId: string, snap: DocumentSnapshot): MessageDto {
  const data = snap.data() as MessageDoc;
  const readBy: Record<string, string> = {};
  for (const [userId, at] of Object.entries(data.readBy ?? {})) readBy[userId] = at.toDate().toISOString();
  return {
    id: snap.id,
    chatId,
    senderId: data.senderId,
    text: data.text,
    createdAt: data.createdAt.toDate().toISOString(),
    readBy,
    editedAt: data.editedAt ? data.editedAt.toDate().toISOString() : null,
    deletedAt: data.deletedAt ? data.deletedAt.toDate().toISOString() : null,
  };
}

export class MessageRepository {
  constructor(private readonly db: Firestore) {}

  /** createdAt is the server's clock, never the client's, so ordering can't be spoofed. */
  async create(chatId: string, senderId: string, text: string): Promise<MessageDto> {
    const ref = this.db.collection(paths.messages(chatId)).doc();
    await ref.set({ senderId, text, createdAt: FieldValue.serverTimestamp(), readBy: {} });
    return toMessageDto(chatId, await ref.get());
  }

  /** Changes the text if userId sent the message and it is not deleted. */
  async edit(chatId: string, messageId: string, userId: string, text: string): Promise<MessageWriteResult> {
    const ref = this.db.doc(paths.message(chatId, messageId));
    const failure = await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return 'NOT_FOUND' as const;
      const data = snap.data() as MessageDoc;
      if (data.senderId !== userId) return 'NOT_SENDER' as const;
      if (data.deletedAt) return 'DELETED' as const;
      tx.update(ref, { text, editedAt: FieldValue.serverTimestamp() });
      return null;
    });
    if (failure) return { ok: false, reason: failure };
    return { ok: true, message: toMessageDto(chatId, await ref.get()) };
  }

  /**
   * Soft delete: clears the text and sets deletedAt once, so history, cursors and
   * receipts that point at the message stay valid. With anySender (a group admin)
   * the caller does not have to be the sender.
   */
  async softDelete(
    chatId: string,
    messageId: string,
    userId: string,
    anySender: boolean,
  ): Promise<MessageWriteResult> {
    const ref = this.db.doc(paths.message(chatId, messageId));
    const failure = await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return 'NOT_FOUND' as const;
      const data = snap.data() as MessageDoc;
      if (!anySender && data.senderId !== userId) return 'NOT_SENDER' as const;
      if (!data.deletedAt) tx.update(ref, { text: '', deletedAt: FieldValue.serverTimestamp() });
      return null;
    });
    if (failure) return { ok: false, reason: failure };
    return { ok: true, message: toMessageDto(chatId, await ref.get()) };
  }

  async findSnapshot(chatId: string, messageId: string): Promise<DocumentSnapshot | null> {
    const snap = await this.db.doc(paths.message(chatId, messageId)).get();
    return snap.exists ? snap : null;
  }

  /**
   * Newest `limit` messages (optionally strictly older than `before`), returned oldest-first.
   * Document id breaks ties between equal timestamps so the order is total and stable.
   */
  async listLatest(chatId: string, limit: number, before?: DocumentSnapshot): Promise<MessageDto[]> {
    let query = this.db
      .collection(paths.messages(chatId))
      .orderBy('createdAt', 'desc')
      .orderBy(FieldPath.documentId(), 'desc')
      .limit(limit);
    if (before) query = query.startAfter(before);
    const snap = await query.get();
    return snap.docs.map((d) => toMessageDto(chatId, d)).reverse();
  }
}
