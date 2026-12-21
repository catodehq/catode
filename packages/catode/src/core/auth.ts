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
};

export type AuthResult
  = | { kind: 'disabled' }
    | { kind: 'anonymous' }
    | ({ kind: 'principal' } & Principal);
