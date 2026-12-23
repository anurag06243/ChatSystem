import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { BadRequestError } from '../errors/AppError';

interface Schemas {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

/**
 * Validates request parts with zod. Parsed (trimmed / coerced) values are
 * stored on res.locals so controllers read typed data, never raw input.
 */
export function validate(schemas: Schemas): RequestHandler {
  return (req, res, next) => {
    for (const part of ['params', 'query', 'body'] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) {
        const detail = result.error.issues
          .map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message))
          .join('; ');
        next(new BadRequestError(`Invalid ${part}: ${detail}`, 'VALIDATION_ERROR'));
        return;
      }
      res.locals[part] = result.data;
    }
    next();
  };
}
