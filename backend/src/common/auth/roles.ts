/** Every role the system knows. A new role (for example a regulator) is added here and nowhere else. */
export const ROLES = ['user', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const ACCOUNT_TYPES = ['entrepreneur', 'legal_entity'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const MONOPOLY_STATUSES = ['none', 'pending', 'confirmed', 'rejected'] as const;
export type MonopolyStatus = (typeof MONOPOLY_STATUSES)[number];

/** Who is making the request, as the guards attach it. */
export interface AuthUser {
  id: string;
  role: Role;
  accountType: AccountType | null;
}
