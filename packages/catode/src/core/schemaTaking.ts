import type * as z from 'zod';

type KeysOf<T> = T extends unknown ? keyof T : never;

/**
 * `unknown` for a schema that takes what `Args` declares: every value of it, and every key of it.
 * Otherwise a type no schema fits, whose key says why. A schema whose type says nothing about its input passes.
 */
export type SchemaTaking<S extends z.ZodType, Args> = unknown extends z.input<S>
  ? unknown
  : [Args] extends [z.input<S>]
      ? [KeysOf<Args>] extends [KeysOf<z.input<S>>]
          ? unknown
          : { 'the schema does not take these keys of its map entry': Exclude<KeysOf<Args>, KeysOf<z.input<S>>> }
      : { 'the schema does not take the arguments its map entry declares': Args };
