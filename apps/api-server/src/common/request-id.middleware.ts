import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'x-request-id';

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

export interface RequestWithContext extends Request {
  requestId?: string;
  requestStartedAt?: number;
}

/**
 * Accepts a client supplied request id only when it is short and made of
 * safe characters (it ends up in a response header and in log lines).
 * Anything else is replaced with a fresh UUID.
 */
export function resolveRequestId(incoming: string | string[] | undefined) {
  if (typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming)) {
    return incoming;
  }
  return randomUUID();
}

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: RequestWithContext, res: Response, next: NextFunction) {
    const requestId = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
    req.requestId = requestId;
    req.requestStartedAt = Date.now();
    res.setHeader(REQUEST_ID_HEADER, requestId);
    next();
  }
}
