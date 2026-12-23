import type { User } from '@prisma/client';
import { NotFoundError } from '../errors/AppError';
import type { UserRepository } from '../repositories/userRepository';
import type { UserDto } from '../types/domain';

export function toUserDto(user: User): UserDto {
  return { id: user.id, name: user.name, createdAt: user.createdAt.toISOString() };
}

export class UserService {
  constructor(private readonly users: UserRepository) {}

  async create(name: string): Promise<UserDto> {
    return toUserDto(await this.users.create(name));
  }

  /** Throws 404 naming the first id that does not exist. */
  async assertExist(ids: string[]): Promise<void> {
    const found = await this.users.findByIds(ids);
    const foundIds = new Set(found.map((u) => u.id));
    const missing = ids.find((id) => !foundIds.has(id));
    if (missing) throw new NotFoundError(`User ${missing} not found`);
  }
}
