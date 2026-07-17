import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

// Uniform error envelope: { error: { code, message } }
export class ApiError extends HTTPException {
  code: string;
  constructor(status: 400 | 401 | 403 | 404 | 500, code: string, message: string) {
    super(status, { message });
    this.code = code;
  }
}

export function errorBody(code: string, message: string) {
  return { error: { code, message } } as const;
}

export function onError(err: Error, c: Context): Response {
  if (err instanceof ApiError) {
    return c.json(errorBody(err.code, err.message), err.status);
  }
  if (err instanceof HTTPException) {
    return c.json(errorBody('http_error', err.message), err.status);
  }
  return c.json(errorBody('internal_error', 'Unexpected error'), 500);
}
