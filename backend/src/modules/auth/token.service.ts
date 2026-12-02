import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { SignJWT, errors, jwtVerify } from 'jose';
import { ROLES, Role } from '../../common/auth/roles';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import { PrismaService } from '../../common/prisma.service';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
}

export interface AccessClaims {
  sub: string;
  role: Role;
}

/**
 * How long a refresh token that was already exchanged may be exchanged again. Two browser tabs or a
 * retried request refresh at the same moment; without this window the second one would look like theft.
 */
export const REUSE_GRACE_MS = 30_000;

const invalid = () => new AppError('TOKEN_INVALID', HttpStatus.UNAUTHORIZED);
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** Issues and checks the two tokens a signed-in client holds: a short access JWT and a rotating refresh token. */
@Injectable()
export class TokenService {
  private readonly secret: Uint8Array;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {
    this.secret = new TextEncoder().encode(config.JWT_SECRET);
  }

  async issue(user: { id: string; role: Role }): Promise<TokenPair> {
    const expiresIn = this.config.ACCESS_TOKEN_TTL_SECONDS;
    const now = Math.floor(Date.now() / 1000);
    const accessToken = await new SignJWT({ role: user.role })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuedAt(now)
      .setExpirationTime(now + expiresIn)
      .sign(this.secret);

    const refreshToken = randomBytes(32).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        id: newId('rtk'),
        userId: user.id,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + this.config.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
      },
    });
    return { accessToken, refreshToken, expiresIn };
  }

  async verifyAccess(token: string): Promise<AccessClaims> {
    try {
      const { payload } = await jwtVerify(token, this.secret, { algorithms: ['HS256'], currentDate: new Date() });
      const role = payload.role as Role;
      if (!payload.sub || !ROLES.includes(role)) throw invalid();
      return { sub: payload.sub, role };
    } catch (error) {
      if (error instanceof errors.JWTExpired) throw new AppError('TOKEN_EXPIRED', HttpStatus.UNAUTHORIZED);
      throw invalid();
    }
  }

  /**
   * Exchanges a refresh token for a new pair. `resolveUser` supplies the current role and may throw
   * (for example when the user has been blocked) to refuse the exchange.
   */
  async rotate(refreshToken: string, resolveUser: (userId: string) => Promise<{ id: string; role: Role }>): Promise<{ userId: string; pair: TokenPair }> {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(refreshToken) } });
    const now = Date.now();
    if (!row || row.revokedAt || row.expiresAt.getTime() <= now) throw invalid();
    if (row.rotatedAt && now - row.rotatedAt.getTime() > REUSE_GRACE_MS) {
      await this.revokeAllFor(row.userId); // an old token resurfacing means someone else holds a copy
      throw invalid();
    }
    const user = await resolveUser(row.userId);
    if (!row.rotatedAt) await this.prisma.refreshToken.update({ where: { id: row.id }, data: { rotatedAt: new Date(now) } });
    return { userId: row.userId, pair: await this.issue(user) };
  }

  /** Sign-out. An unknown token is ignored. */
  async revoke(refreshToken: string): Promise<void> {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(refreshToken) } });
    if (row && !row.revokedAt) await this.prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
  }

  async revokeAllFor(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }
}
