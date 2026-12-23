import { z } from '@/core/zod';

export const ROLES = [
  'viewer',
  'operator',
  'admin',
] as const;

export const roleSchema = z.enum(ROLES);

export type Role = (typeof ROLES)[number];

export const ROLE_RANK: Record<Role, number> = {
  viewer: 1,
  operator: 2,
  admin: 3,
};

export function hasRole(
  actual: Role,
  required: Role,
): boolean {
  return ROLE_RANK[actual] >= ROLE_RANK[required];
}

export type Principal = {
  role: Role;
  clientId?: string;
  /** Where the role comes from: a trusted network, an access client's token, or a transport's own config. */
  via: 'network' | 'token' | 'config';
  /** The access client's name, when `via` is `token`. */
  name?: string;
};

export type AuthResult
  = | { kind: 'disabled' }
    | { kind: 'anonymous' }
    | ({ kind: 'principal' } & Principal);

/** What a caller may be told about its own access. `open` = authentication is off. */
export type AccessInfo
  = | { via: 'open' | 'anonymous' }
    | {
      via: Principal['via'];
      role: Role;
      client?: string;
    };

export function describeAccess(auth: AuthResult): AccessInfo {
  if (auth.kind === 'disabled') {
    return { via: 'open' };
  }
  if (auth.kind === 'anonymous') {
    return { via: 'anonymous' };
  }
  return {
    via: auth.via,
    role: auth.role,
    ...(auth.name !== undefined ? { client: auth.name } : {}),
  };
}
