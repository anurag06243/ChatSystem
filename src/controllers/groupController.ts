import type { Request, Response } from 'express';
import type { GroupService } from '../services/groupService';
import type { ChatIdParams } from '../validation/chatSchemas';
import type {
  AddMembersBody,
  CreateGroupBody,
  LeaveBody,
  MemberActionBody,
  RenameBody,
} from '../validation/groupSchemas';

export class GroupController {
  constructor(private readonly groups: GroupService) {}

  create = async (_req: Request, res: Response): Promise<void> => {
    const { creatorId, name, memberIds } = res.locals.body as CreateGroupBody;
    res.status(201).json(await this.groups.create(creatorId, name, memberIds));
  };

  addMembers = async (_req: Request, res: Response): Promise<void> => {
    const { chatId } = res.locals.params as ChatIdParams;
    const { actorId, userIds } = res.locals.body as AddMembersBody;
    res.json(await this.groups.addMembers(chatId, actorId, userIds));
  };

  removeMember = async (_req: Request, res: Response): Promise<void> => {
    const { chatId } = res.locals.params as ChatIdParams;
    const { actorId, userId } = res.locals.body as MemberActionBody;
    res.json(await this.groups.removeMember(chatId, actorId, userId));
  };

  leave = async (_req: Request, res: Response): Promise<void> => {
    const { chatId } = res.locals.params as ChatIdParams;
    const { userId } = res.locals.body as LeaveBody;
    res.json(await this.groups.leave(chatId, userId));
  };

  rename = async (_req: Request, res: Response): Promise<void> => {
    const { chatId } = res.locals.params as ChatIdParams;
    const { actorId, name } = res.locals.body as RenameBody;
    res.json(await this.groups.rename(chatId, actorId, name));
  };

  promote = async (_req: Request, res: Response): Promise<void> => {
    const { chatId } = res.locals.params as ChatIdParams;
    const { actorId, userId } = res.locals.body as MemberActionBody;
    res.json(await this.groups.promote(chatId, actorId, userId));
  };
}
