import type { Role } from '@/core/auth';
import type { z } from '@/core/zod';
import type { authConfigSchema } from './configSchema';
import type {
  approveSchema,
  accessRequestSchema,
  accessClientSchema,
} from './schemas';

export type AuthConfig = z.infer<typeof authConfigSchema>;

export type AccessClient = z.infer<typeof accessClientSchema>;

export type AuthState = Record<string, AccessClient>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'auth:requested': AccessClient;
    'auth:approved': { id: string;
      role: Role;
      approvedAt: string; };
    'auth:rejected': { id: string };
    'auth:revoked': { id: string;
      revokedAt: string; };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'auth:request': { args: z.input<typeof accessRequestSchema> };
    'auth:approve': { args: z.input<typeof approveSchema> };
    'auth:reject': { args: { id: string } };
    'auth:revoke': { args: { id: string } };
  }
}
