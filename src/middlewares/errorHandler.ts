import type { ErrorRequestHandler } from 'express';
import { AppError } from '../errors/AppError';

interface ErrorBody {
  error: { code: string; message: string };
}

function isJsonSyntaxError(err: unknown): boolean {
  return err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400;
}

export const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  if (err instanceof AppError) {
    const body: ErrorBody = { error: { code: err.code, message: err.message } };
    res.status(err.status).json(body);
    return;
  }
  if (isJsonSyntaxError(err)) {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON' } });
    return;
  }
  console.error('Unhandled error:', err);
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong' } });
};
