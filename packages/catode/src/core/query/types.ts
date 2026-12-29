import type * as z from 'zod';
import type { Role } from '@/core/auth';
import type { SchemaTaking } from '@/core/schemaTaking';
import type { QueryMap } from '@catode/catode/wire';

/** What `select` returns: the `result` of the query's `QueryMap` entry, anything for a name that is not in the map. */
type QuerySelectResult<N extends string> = N extends keyof QueryMap ? QueryMap[N]['result'] : unknown;

/** What `register` asks of the schema of a query in `QueryMap`: that it takes the entry's `args`. Nothing for another name. */
export type QuerySchemaCheck<S extends z.ZodType, N extends string> = N extends keyof QueryMap
  ? SchemaTaking<S, QueryMap[N]['args']>
  : unknown;

export type QueryDefinition<
  State extends Record<string, unknown> = Record<string, unknown>,
  S extends z.ZodType = z.ZodType,
  N extends string = string,
> = {
  name: N;
  description?: string;
  /** The slices `select` receives, keyed by slice name. It receives no others. */
  slices: readonly (keyof State & string)[];
  schema: S;
  /** Synchronous: a returned promise is refused. */
  select: (state: State, args: z.infer<S>) => QuerySelectResult<N>;
  /** Minimum role to read via an authenticated transport. Defaults to `viewer`. */
  readRole?: Role;
};

export type QueryDescription = {
  name: string;
  description?: string;
  slices: readonly string[];
  /** JSON Schema of the args a caller passes. */
  schema: unknown;
};
