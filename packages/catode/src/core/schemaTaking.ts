import type * as z from 'zod';

/**
 * `unknown` for a schema that takes what `Args` declares: every value of it, and every key of it.
 * Otherwise a type no schema fits, whose key says why.
 */
export type SchemaTaking<S extends z.ZodType, Args> = [Args, keyof Args] extends [z.input<S>, keyof z.input<S>]
  ? unknown
  : { 'the schema does not take the arguments its map entry declares': Args };
