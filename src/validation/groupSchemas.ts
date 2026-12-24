import { z } from 'zod';
import { uuid } from './common';

export const MAX_GROUP_MEMBERS = 100;

const groupName = z.string().trim().min(1, 'name is required').max(100);
const userIdList = z.array(uuid).min(1).max(MAX_GROUP_MEMBERS);

export const createGroupBody = z.object({ creatorId: uuid, name: groupName, memberIds: userIdList });
export type CreateGroupBody = z.infer<typeof createGroupBody>;
