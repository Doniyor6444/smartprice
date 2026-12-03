import { CanActivate, ExecutionContext, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../errors';
import type { AuthRequest } from './current-user';
import type { Role } from './roles';

const ROLES_KEY = 'roles';

/** Limits a controller or a route to the given roles. Use together with AuthGuard and RolesGuard. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const allowed = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!allowed || allowed.length === 0) return true;
    const user = context.switchToHttp().getRequest<AuthRequest>().user;
    if (!user || !allowed.includes(user.role)) throw new AppError('FORBIDDEN', HttpStatus.FORBIDDEN);
    return true;
  }
}
