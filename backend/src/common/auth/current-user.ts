import { ExecutionContext, createParamDecorator } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { AuthUser } from './roles';

export type AuthRequest = FastifyRequest & { user?: AuthUser };

/** The signed-in user, as AuthGuard attached it. */
export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext): AuthUser => {
  return context.switchToHttp().getRequest<AuthRequest>().user as AuthUser;
});

export const UserId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  return (context.switchToHttp().getRequest<AuthRequest>().user as AuthUser).id;
});
