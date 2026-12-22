import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { scrubPii } from './monitoring';
import { REQUEST_ID_HEADER, RequestWithContext } from './request-id.middleware';

const MAX_MESSAGE_LENGTH = 500;
const MAX_STACK_LINES = 8;

/**
 * Global exception filter.
 * - HttpException: status and body are returned exactly as Nest would.
 * - Anything else: generic 500, no stack or driver/Prisma text for the client.
 * - Every 5xx (and every unhandled error) is logged as one JSON line with a
 *   request id, route pattern (no query string, no body) and scrubbed details.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<RequestWithContext>();
    const res = ctx.getResponse<Response>();

    const isHttp = exception instanceof HttpException;
    const status = isHttp
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status >= 500) {
      this.logError(exception, status, req, res);
    }

    if (res.headersSent) return;

    if (isHttp) {
      const body = exception.getResponse();
      res
        .status(status)
        .json(
          typeof body === 'string'
            ? { statusCode: status, message: body }
            : body,
        );
      return;
    }

    res.status(status).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    });
  }

  private logError(
    exception: unknown,
    status: number,
    req: RequestWithContext,
    res: Response,
  ) {
    const headerValue = res.getHeader?.(REQUEST_ID_HEADER);
    const requestId =
      req.requestId ?? (typeof headerValue === 'string' ? headerValue : null);

    const error =
      exception instanceof Error
        ? exception
        : new Error(String(exception ?? 'Unknown error'));
    const code = (exception as { code?: unknown } | null)?.code;

    const line = {
      event: 'http_error',
      requestId,
      method: req.method,
      route: this.resolveRoute(req),
      status,
      durationMs: req.requestStartedAt
        ? Math.max(0, Date.now() - req.requestStartedAt)
        : null,
      errorName: error.name,
      ...(typeof code === 'string' ? { errorCode: code } : {}),
      message: scrubPii(error.message).slice(0, MAX_MESSAGE_LENGTH),
      stack: scrubPii(
        (error.stack ?? '').split('\n').slice(0, MAX_STACK_LINES).join('\n'),
      ),
    };

    this.logger.error(JSON.stringify(line));
  }

  /** Route pattern when matched, otherwise the path without query string. */
  private resolveRoute(req: RequestWithContext): string {
    const pattern = (req.route as { path?: unknown } | undefined)?.path;
    if (typeof pattern === 'string') {
      return `${req.baseUrl ?? ''}${pattern}`;
    }
    return (req.originalUrl ?? req.url ?? '').split('?')[0];
  }
}
