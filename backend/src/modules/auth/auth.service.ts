import { timingSafeEqual } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { User } from '@prisma/client';
import type { Role } from '../../common/auth/roles';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { AppError } from '../../common/errors';
import { PrismaService } from '../../common/prisma.service';
import { UserDto, UserService } from '../user/user.service';
import { IDENTITY_PROVIDER, IdentityProvider } from './identity/types';
import { TokenPair, TokenService } from './token.service';

export type SignInResult = TokenPair & { user: UserDto };

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(IDENTITY_PROVIDER) private readonly identity: IdentityProvider,
    private readonly prisma: PrismaService,
    private readonly users: UserService,
    private readonly tokens: TokenService,
  ) {
    if (config.AUTH_DEV_LOGIN && config.NODE_ENV === 'production') {
      this.logger.warn('AUTH_DEV_LOGIN is on in production: anyone holding AUTH_DEV_LOGIN_KEY can sign in as any seller. Switch it off after the demo.');
    }
  }

  get devLoginEnabled(): boolean {
    return this.config.AUTH_DEV_LOGIN;
  }

  async signInWithGoogle(idToken: string): Promise<SignInResult> {
    const identity = await this.identity.verify(idToken);
    return this.startSession(await this.users.upsertFromIdentity(identity));
  }

  /** Demo fallback for when Google cannot be reached. Needs the shared key and never signs an administrator in. */
  async devLogin(email: string, name: string | undefined, key: string): Promise<SignInResult> {
    const expected = this.config.AUTH_DEV_LOGIN_KEY;
    if (!expected || !sameText(key, expected)) throw new AppError('CREDENTIALS_INVALID', HttpStatus.UNAUTHORIZED);
    const normalized = email.trim().toLowerCase();
    const user = await this.users.upsertFromIdentity({
      provider: 'dev',
      subject: `dev:${normalized}`,
      email: normalized,
      name: name ?? normalized.split('@')[0],
      avatarUrl: null,
    });
    return this.startSession(user);
  }

  /** Issues tokens for a user whose identity has just been proven. */
  async startSession(user: User): Promise<SignInResult> {
    if (user.blocked) throw new AppError('USER_BLOCKED', HttpStatus.FORBIDDEN);
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const pair = await this.tokens.issue({ id: user.id, role: user.role as Role });
    return { ...pair, user: await this.users.describe(user) };
  }

  async refresh(refreshToken: string): Promise<SignInResult> {
    let current: User | null = null;
    const { pair } = await this.tokens.rotate(refreshToken, async (userId) => {
      current = await this.users.findById(userId);
      if (!current) throw new AppError('TOKEN_INVALID', HttpStatus.UNAUTHORIZED);
      if (current.blocked) throw new AppError('USER_BLOCKED', HttpStatus.FORBIDDEN);
      return { id: current.id, role: current.role as Role };
    });
    return { ...pair, user: await this.users.describe(current as unknown as User) };
  }

  logout(refreshToken: string): Promise<void> {
    return this.tokens.revoke(refreshToken);
  }
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
