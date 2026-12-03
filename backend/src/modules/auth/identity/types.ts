/** Who an outside identity provider says the person is. */
export interface Identity {
  provider: string;
  /** The provider's own stable id for the person. */
  subject: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

/**
 * One way of proving who a person is. Google is the only one today; another (OneID, E-imzo)
 * is a new class implementing this and a line in AuthModule.
 */
export interface IdentityProvider {
  readonly name: string;
  /** Resolves with the verified identity or throws AppError GOOGLE_TOKEN_INVALID (401). */
  verify(credential: string): Promise<Identity>;
}

export const IDENTITY_PROVIDER = Symbol('IDENTITY_PROVIDER');
