import type * as z from 'zod';
import type { Role } from '@/core/auth';

export type QueryDefinition<
  State extends Record<string, unknown> = Record<string, unknown>,
  S extends z.ZodType = z.ZodType,
> = {
  name: string;
  description?: string;
  /** The slices `select` receives, keyed by slice name. It receives no others. */
  slices: readonly (keyof State & string)[];
  schema: S;
  /** Synchronous: a returned promise is refused. */
  select: (state: State, args: z.infer<S>) => unknown;
  /** Minimum role to read via an authenticated transport. Defaults to `viewer`. */
  readRole?: Role;
};

export type Query = Record<string, unknown>;

export type QueryDescription = {
  name: string;
  description?: string;
  slices: string[];
  /** JSON Schema of the args a caller passes. */
  schema: unknown;
};
