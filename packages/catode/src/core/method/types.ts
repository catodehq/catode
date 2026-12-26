import type * as z from 'zod';

/**
 * A function one plugin offers to the other plugins of the same gateway process.
 * No transport offers a method and nothing authorizes a call: what an operator or a client should reach is a command or a query.
 */
export type MethodDefinition<S extends z.ZodType = z.ZodType> = {
  name: string;
  description?: string;
  /** Checked on every call. Use `z.custom` or `z.any` for a field that holds an object with functions. */
  schema: S;
  /** May return a promise. What it throws reaches the caller unchanged. */
  handler: (args: z.infer<S>) => unknown;
};
