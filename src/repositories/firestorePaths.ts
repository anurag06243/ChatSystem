export const paths = {
  messages: (chatId: string) => `chats/${chatId}/messages`,
  message: (chatId: string, messageId: string) => `chats/${chatId}/messages/${messageId}`,
  member: (chatId: string, userId: string) => `chats/${chatId}/members/${userId}`,
};
