import { BadRequestError, ForbiddenError, NotFoundError } from '../errors/AppError';
import type { ChatRepository, ChatWithMembers } from '../repositories/chatRepository';
import type { ReceiptRepository } from '../repositories/receiptRepository';
import type { ChatDetailsDto } from '../types/domain';
import { MAX_GROUP_MEMBERS } from '../validation/groupSchemas';
import type { ChatService } from './chatService';
import type { UserService } from './userService';

export class GroupService {
  constructor(
    private readonly chats: ChatRepository,
    private readonly chatService: ChatService,
    private readonly users: UserService,
    private readonly receipts: ReceiptRepository,
  ) {}

  async create(creatorId: string, name: string, memberIds: string[]): Promise<{ chatId: string }> {
    const others = [...new Set(memberIds)].filter((id) => id !== creatorId);
    if (others.length === 0) throw new BadRequestError('A group needs at least one member besides the creator');
    if (others.length + 1 > MAX_GROUP_MEMBERS) {
      throw new BadRequestError(`A group can have at most ${MAX_GROUP_MEMBERS} members`);
    }
    await this.users.assertExist([creatorId, ...others]);
    const chat = await this.chats.createGroup(name, creatorId, others);
    return { chatId: chat.id };
  }

  async addMembers(chatId: string, actorId: string, userIds: string[]): Promise<ChatDetailsDto> {
    const group = await this.loadGroup(chatId);
    assertAdmin(group, actorId);
    const ids = [...new Set(userIds)];
    await this.users.assertExist(ids);
    const added = await this.chats.addMembersWithinLimit(chatId, ids, MAX_GROUP_MEMBERS);
    if (!added) throw new BadRequestError(`A group can have at most ${MAX_GROUP_MEMBERS} members`);
    return this.chatService.getDetails(chatId);
  }

  async removeMember(chatId: string, actorId: string, userId: string): Promise<ChatDetailsDto> {
    if (actorId === userId) return this.leave(chatId, userId);
    const group = await this.loadGroup(chatId);
    assertAdmin(group, actorId);
    if (!isMember(group, userId)) throw new NotFoundError(`User ${userId} is not in this group`);
    return this.dropMember(chatId, userId);
  }

  async leave(chatId: string, userId: string): Promise<ChatDetailsDto> {
    const group = await this.loadGroup(chatId);
    if (!isMember(group, userId)) throw new ForbiddenError(`User ${userId} is not a member of chat ${chatId}`);
    return this.dropMember(chatId, userId);
  }

  async rename(chatId: string, actorId: string, name: string): Promise<ChatDetailsDto> {
    const group = await this.loadGroup(chatId);
    assertAdmin(group, actorId);
    await this.chats.rename(chatId, name);
    return this.chatService.getDetails(chatId);
  }

  async promote(chatId: string, actorId: string, userId: string): Promise<ChatDetailsDto> {
    const group = await this.loadGroup(chatId);
    assertAdmin(group, actorId);
    if (!isMember(group, userId)) throw new NotFoundError(`User ${userId} is not in this group`);
    await this.chats.setRole(chatId, userId, 'ADMIN');
    return this.chatService.getDetails(chatId);
  }

  private async dropMember(chatId: string, userId: string): Promise<ChatDetailsDto> {
    await this.chats.removeMemberEnsuringAdmin(chatId, userId);
    await this.receipts.deleteMemberState(chatId, userId);
    return this.chatService.getDetails(chatId);
  }

  /** 404 if the chat is missing, 400 if it is a 1:1 chat. */
  private async loadGroup(chatId: string): Promise<ChatWithMembers> {
    const chat = await this.chatService.assertExists(chatId);
    if (chat.type !== 'GROUP') throw new BadRequestError('This action is only available for group chats');
    return chat;
  }
}

function isMember(group: ChatWithMembers, userId: string): boolean {
  return group.members.some((m) => m.userId === userId);
}

function assertAdmin(group: ChatWithMembers, actorId: string): void {
  const actor = group.members.find((m) => m.userId === actorId);
  if (!actor) throw new ForbiddenError(`User ${actorId} is not a member of chat ${group.id}`);
  if (actor.role !== 'ADMIN') throw new ForbiddenError('Only group admins can do this');
}
