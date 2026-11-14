import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { hasMessage, parseLocale, t } from './i18n';

/** Domain error carrying a stable machine code; the message is localized by the filter. */
export class AppError extends Error {
  constructor(
    readonly code: string,
    readonly status: number = HttpStatus.BAD_REQUEST,
    readonly details?: unknown,
    message?: string,
  ) {
    super(message ?? code);
  }

  static notFound(code: string): AppError {
    return new AppError(code, HttpStatus.NOT_FOUND);
  }
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const reply = ctx.getResponse<FastifyReply>();
    const request = ctx.getRequest<FastifyRequest>();
    const locale = parseLocale(request.headers['accept-language']);

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let details: unknown;
    let message: string | undefined;

    if (exception instanceof AppError) {
      ({ status, code, details } = exception);
      if (exception.message !== exception.code) message = exception.message;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = status === 404 ? 'NOT_FOUND' : status === 413 ? 'FILE_TOO_LARGE' : status < 500 ? 'VALIDATION_ERROR' : code;
    } else if (isFastifyError(exception)) {
      status = exception.statusCode;
      code = exception.code === 'FST_REQ_FILE_TOO_LARGE' ? 'FILE_TOO_LARGE' : 'VALIDATION_ERROR';
    }

    if (status >= 500) {
      this.logger.error(exception instanceof Error ? (exception.stack ?? exception.message) : String(exception));
    }
    if (reply.raw.headersSent) return;

    const text = message ?? (hasMessage(code) ? t(code, locale) : t('INTERNAL_ERROR', locale));
    void reply.status(status).send({ error: { code, message: text, ...(details ? { details } : {}) } });
  }
}

function isFastifyError(e: unknown): e is { statusCode: number; code?: string } {
  return typeof e === 'object' && e !== null && typeof (e as { statusCode?: unknown }).statusCode === 'number' &&
    (e as { statusCode: number }).statusCode < 500;
}
