import { ExecutionContext, createParamDecorator } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { Locale, parseLocale } from './i18n';

/** The language the client asked for in `Accept-Language`. */
export const Lang = createParamDecorator((_: unknown, context: ExecutionContext): Locale => {
  return parseLocale(context.switchToHttp().getRequest<FastifyRequest>().headers['accept-language']);
});
