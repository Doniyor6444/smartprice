import { HttpStatus } from '@nestjs/common';
import { z } from 'zod';
import { AppError } from '../../../common/errors';
import type { Identity, IdentityProvider } from './types';

const credentialSchema = z.object({
  sub: z.string().min(1),
  email: z.string().email(),
  name: z.string().optional(),
  picture: z.string().optional(),
  emailVerified: z.boolean().optional(),
});

/** Scripted provider for tests and local work without Google: the credential is a JSON description of the person. */
export class FakeIdentityProvider implements IdentityProvider {
  readonly name = 'fake';

  async verify(credential: string): Promise<Identity> {
    const refused = new AppError('GOOGLE_TOKEN_INVALID', HttpStatus.UNAUTHORIZED);
    let raw: unknown;
    try {
      raw = JSON.parse(credential);
    } catch {
      throw refused;
    }
    const parsed = credentialSchema.safeParse(raw);
    if (!parsed.success || parsed.data.emailVerified === false) throw refused;
    const { sub, email, name, picture } = parsed.data;
    return { provider: this.name, subject: sub, email, name: name ?? email.split('@')[0], avatarUrl: picture ?? null };
  }
}
