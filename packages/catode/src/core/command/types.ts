import type * as z from 'zod';
import type { Role } from '@/core/auth';

export type CommandDefinition<S extends z.ZodType = z.ZodType> = {
  name: string;
  description?: string;
  schema: S;
  /** May return a value, or a promise of one: `execute` resolves with it and transports send it to the caller, so it must survive `JSON.stringify`. It is not validated. */
  handler: (args: z.infer<S>) => unknown;
  /** Minimum role to dispatch via an authenticated transport. Defaults to `operator`. */
  requiredRole?: Role;
  /** True when these args ask to run even though a guard objects (a `force` flag). Unset = guards always hold. */
  overridesGuards?: (args: z.infer<S>) => boolean;
};

/** Why a command should not run with these args, or `undefined` when there is no objection. */
export type CommandGuard<A = Record<string, unknown>> = (args: A) => string | undefined;

export type Command = Record<string, unknown>;

export type ExecuteOptions = {
  /** Privilege ceiling for indirect execution (scripts/cron/webhooks confused-deputy guard). Unset = no cap. */
  maxRole?: Role;
};
