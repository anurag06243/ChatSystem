import { z } from 'zod';

/** Postgres ids are UUIDs; validating up front turns bad ids into 400s instead of DB errors. */
export const uuid = z.string().trim().uuid({ message: 'must be a valid UUID' });
