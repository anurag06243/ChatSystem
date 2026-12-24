import { z } from 'zod';
import { uuid } from './common';

export const MAX_GROUP_MEMBERS = 100;

const groupName = z.string().trim().min(1, 'name is required').max(100);
const userIdList = z.array(uuid).min(1).max(MAX_GROUP_MEMBERS);

export const createGroupBody = z.object({ creatorId: uuid, name: groupName, memberIds: userIdList });
export type CreateGroupBody = z.infer<typeof createGroupBody>;

export const addMembersBody = z.object({ actorId: uuid, userIds: userIdList });
export type AddMembersBody = z.infer<typeof addMembersBody>;

/** Used by remove and promote: an admin acting on one member. */
export const memberActionBody = z.object({ actorId: uuid, userId: uuid });
export type MemberActionBody = z.infer<typeof memberActionBody>;

export const leaveBody = z.object({ userId: uuid });
export type LeaveBody = z.infer<typeof leaveBody>;

export const renameBody = z.object({ actorId: uuid, name: groupName });
export type RenameBody = z.infer<typeof renameBody>;
