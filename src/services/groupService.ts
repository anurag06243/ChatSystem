import { BadRequestError } from '../errors/AppError';
import type { ChatRepository } from '../repositories/chatRepository';
import { MAX_GROUP_MEMBERS } from '../validation/groupSchemas';
import type { UserService } from './userService';

export class GroupService {
  constructor(
    private readonly chats: ChatRepository,
    private readonly users: UserService,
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
}
