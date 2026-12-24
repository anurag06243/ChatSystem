export interface UserDto {
  id: string;
  name: string;
  createdAt: string;
}

export interface ChatDto {
  chatId: string;
  type: 'DIRECT' | 'GROUP';
  name: string | null;
  memberIds: string[];
  createdAt: string;
}

export interface ChatMemberDto {
  userId: string;
  role: 'ADMIN' | 'MEMBER';
  joinedAt: string;
}

export interface ChatDetailsDto {
  chatId: string;
  type: 'DIRECT' | 'GROUP';
  name: string | null;
  createdAt: string;
  members: ChatMemberDto[];
}

export interface MessageDto {
  id: string;
  chatId: string;
  senderId: string;
  text: string;
  createdAt: string;
  /** userId -> ISO time the user first read the message */
  readBy: Record<string, string>;
  /** Set when the sender last changed the text. */
  editedAt: string | null;
  /** Set when the message was deleted; its text is then empty. */
  deletedAt: string | null;
}

export interface ReadReceiptDto {
  chatId: string;
  messageId: string;
  userId: string;
  readAt: string;
}

export interface LastSeenDto {
  chatId: string;
  userId: string;
  lastSeenMessageId: string;
  lastSeenAt: string;
}
