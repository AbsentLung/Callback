import type { FastifyError, FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export const notFound = (what: string) => new HttpError(404, `${what} not found`);

// Drizzle wraps the pg error, so the SQLSTATE code sits on err.cause.
function isUniqueViolation(err: Error): boolean {
  const pgError = err.cause ?? err;
  return typeof pgError === 'object' && pgError !== null && 'code' in pgError
    && pgError.code === '23505';
}

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError | Error, request, reply) => {
    if (err instanceof ZodError) {
      return reply.status(400).send({ error: 'Invalid request', issues: err.issues });
    }
    if (err instanceof HttpError) {
      if (err.statusCode >= 500) request.log.error(err);
      return reply.status(err.statusCode).send({ error: err.message });
    }
    if (isUniqueViolation(err)) {
      return reply.status(409).send({ error: 'Already exists' });
    }
    const status = 'statusCode' in err && err.statusCode ? err.statusCode : 500;
    if (status >= 500) request.log.error(err);
    // Never leak internals (SQL, stack) to the client.
    return reply.status(status).send({ error: status >= 500 ? 'Internal error' : err.message });
  });
}
