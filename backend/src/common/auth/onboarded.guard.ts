import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { AppError } from '../errors';
import type { AuthRequest } from './current-user';

/** Sends a seller who has not yet chosen an account type back to onboarding. Use after AuthGuard. */
@Injectable()
export class OnboardedGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest<AuthRequest>().user;
    if (user && user.role === 'user' && user.accountType === null) throw new AppError('ONBOARDING_REQUIRED', HttpStatus.FORBIDDEN);
    return true;
  }
}
