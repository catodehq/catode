import type * as z from 'zod';
import type { Role } from '@/core/auth';

export type CommandDefinition<S extends z.ZodType = z.ZodType> = {
  name: string;
  description?: string;
  schema: S;
  handler: (args: z.infer<S>) => Promise<void> | void;
  /** Minimum role to dispatch via an authenticated transport. Defaults to `operator`. */
  requiredRole?: Role;
};

export type Command = Record<string, unknown>;

export type ExecuteOptions = {
  /** Privilege ceiling for indirect execution (scripts/cron/webhooks confused-deputy guard). Unset = no cap. */
  maxRole?: Role;
};
