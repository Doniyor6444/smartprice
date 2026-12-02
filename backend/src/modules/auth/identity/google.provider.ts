import { HttpStatus, Logger } from '@nestjs/common';
import { JWTVerifyGetKey, createRemoteJWKSet, jwtVerify } from 'jose';
import type { AppConfig } from '../../../common/config';
import { AppError } from '../../../common/errors';
import type { Identity, IdentityProvider } from './types';

const GOOGLE_KEYS = new URL('https://www.googleapis.com/oauth2/v3/certs');
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

/** Verifies the ID token the Google sign-in button hands to the browser. */
export class GoogleIdentityProvider implements IdentityProvider {
  readonly name = 'google';
  private readonly logger = new Logger(GoogleIdentityProvider.name);

  /** `keys` is Google's published key set; tests pass their own. */
  constructor(
    private readonly config: AppConfig,
    private readonly keys: JWTVerifyGetKey = createRemoteJWKSet(GOOGLE_KEYS),
  ) {
    if (!config.GOOGLE_CLIENT_ID) this.logger.warn('GOOGLE_CLIENT_ID is not set; Google sign-in will refuse every token');
  }

  async verify(credential: string): Promise<Identity> {
    const refused = new AppError('GOOGLE_TOKEN_INVALID', HttpStatus.UNAUTHORIZED);
    if (!this.config.GOOGLE_CLIENT_ID) throw refused;
    try {
      const { payload } = await jwtVerify(credential, this.keys, { audience: this.config.GOOGLE_CLIENT_ID, issuer: GOOGLE_ISSUERS });
      if (!payload.sub || typeof payload.email !== 'string' || payload.email_verified !== true) throw refused;
      return {
        provider: this.name,
        subject: payload.sub,
        email: payload.email,
        name: typeof payload.name === 'string' && payload.name ? payload.name : payload.email.split('@')[0],
        avatarUrl: typeof payload.picture === 'string' ? payload.picture : null,
      };
    } catch (error) {
      if (!(error instanceof AppError)) this.logger.warn(`Google token refused: ${error instanceof Error ? error.message : String(error)}`);
      throw refused;
    }
  }
}
