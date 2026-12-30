import type * as z from 'zod';
import type { Role } from '@/core/auth';
import type { SchemaTaking } from '@/core/schemaTaking';
import type {
  CommandArgs,
  CommandMap,
  CommandResult,
} from '@catode/catode/wire';

/** What a handler returns: the `result` of the command's `CommandMap` entry, nothing when the entry declares none, anything for a name that is not in the map. */
type CommandHandlerResult<N extends string> = N extends keyof CommandMap ? CommandResult<N> : unknown;

/** What `register` asks of the schema of a command in `CommandMap`: that it takes the entry's `args`. Nothing for another name. */
export type CommandSchemaCheck<S extends z.ZodType, N extends string> = N extends keyof CommandMap
  ? SchemaTaking<S, CommandArgs<N>>
  : unknown;

export type CommandDefinition<
  S extends z.ZodType = z.ZodType,
  N extends string = string,
> = {
  name: N;
  description?: string;
  schema: S;
  /** `execute` resolves with the returned value and transports send it to the caller, so it must survive `JSON.stringify`. It is not validated at run time. */
  handler: (args: z.infer<S>) => CommandHandlerResult<N> | Promise<CommandHandlerResult<N>>;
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
