import { FieldPath, FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { LastSeenDto, ReadReceiptDto } from '../types/domain';
import { paths } from './firestorePaths';

/** Shape stored at chats/{chatId}/members/{userId}. */
interface MemberDoc {
  lastSeenMessageId: string;
  /** createdAt of the last seen message; used to keep the pointer moving forward only. */
  lastSeenMessageCreatedAt: Timestamp;
  lastSeenAt: Timestamp;
}

/** Same (createdAt, id) order the message list uses. */
function isAfter(aTime: Timestamp, aId: string, bTime: Timestamp, bId: string): boolean {
  const cmp = aTime.valueOf().localeCompare(bTime.valueOf());
  return cmp > 0 || (cmp === 0 && aId > bId);
}

export class ReceiptRepository {
  constructor(private readonly db: Firestore) {}

  /**
   * Sets readBy.{userId} once; later calls keep the first time.
   * Returns null when the message does not exist in this chat.
   */
  async markRead(chatId: string, messageId: string, userId: string): Promise<ReadReceiptDto | null> {
    const ref = this.db.doc(paths.message(chatId, messageId));
    const field = new FieldPath('readBy', userId);

    const found = await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      if (snap.get(field) === undefined) tx.update(ref, field, FieldValue.serverTimestamp());
      return true;
    });
    if (!found) return null;

    const readAt = (await ref.get()).get(field) as Timestamp;
    return { chatId, messageId, userId, readAt: readAt.toDate().toISOString() };
  }

  /** Drops a user's per-chat state (last seen) when they leave or are removed from a chat. */
  async deleteMemberState(chatId: string, userId: string): Promise<void> {
    await this.db.doc(paths.member(chatId, userId)).delete();
  }

  /**
   * Moves the user's last-seen pointer to messageId unless it already points
   * at a newer message (out-of-order or multi-device updates never move it back).
   * Returns null when the message does not exist in this chat.
   */
  async updateLastSeen(chatId: string, userId: string, messageId: string): Promise<LastSeenDto | null> {
    const messageRef = this.db.doc(paths.message(chatId, messageId));
    const memberRef = this.db.doc(paths.member(chatId, userId));

    const found = await this.db.runTransaction(async (tx) => {
      const [message, member] = await Promise.all([tx.get(messageRef), tx.get(memberRef)]);
      if (!message.exists) return false;

      const messageTime = message.get('createdAt') as Timestamp;
      const current = member.data() as MemberDoc | undefined;
      const isNewer =
        !current ||
        isAfter(messageTime, messageId, current.lastSeenMessageCreatedAt, current.lastSeenMessageId);
      if (isNewer) {
        tx.set(memberRef, {
          lastSeenMessageId: messageId,
          lastSeenMessageCreatedAt: messageTime,
          lastSeenAt: FieldValue.serverTimestamp(),
        });
      }
      return true;
    });
    if (!found) return null;

    const doc = (await memberRef.get()).data() as MemberDoc;
    return {
      chatId,
      userId,
      lastSeenMessageId: doc.lastSeenMessageId,
      lastSeenAt: doc.lastSeenAt.toDate().toISOString(),
    };
  }
}
