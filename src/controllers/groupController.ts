import type { Request, Response } from 'express';
import type { GroupService } from '../services/groupService';
import type { CreateGroupBody } from '../validation/groupSchemas';

export class GroupController {
  constructor(private readonly groups: GroupService) {}

  create = async (_req: Request, res: Response): Promise<void> => {
    const { creatorId, name, memberIds } = res.locals.body as CreateGroupBody;
    res.status(201).json(await this.groups.create(creatorId, name, memberIds));
  };
}
