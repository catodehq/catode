import { z } from '@/core/zod';
import type {
  ZodObject,
  ZodType,
} from '@/core/zod';

/** A patch of `T` without its key `K`: every field may be left out, and one that `T` does not require may be `null`, which removes it. */
export type PatchOf<T, K extends keyof T> = {
  [P in Exclude<keyof T, K>]?: undefined extends T[P] ? T[P] | null : T[P] | undefined;
};

type AnyField = ZodType & { unwrap?: () => ZodType };

function withoutDefault(field: AnyField): ZodType {
  if (!(field instanceof z.ZodDefault || field instanceof z.ZodPrefault)) {
    return field;
  }
  const annotations = field.meta();
  return annotations === undefined ? field.unwrap() : field.unwrap().meta(annotations);
}

/**
 * The schema of a patch for an entity: no key, every field optional, no default applied to a field the patch
 * leaves out, and `null` accepted for a field the entity does not require.
 */
export function patchSchema<S extends ZodObject, K extends keyof z.input<S> & string>(
  entity: S,
  key: K,
): ZodType<PatchOf<z.input<S>, K>, PatchOf<z.input<S>, K>> {
  const fields = Object.entries(entity.shape as Record<string, AnyField>)
    .filter(([name]) => name !== key)
    .map(([
      name,
      field,
    ]) => [
      name,
      field.safeParse(undefined).success
        ? withoutDefault(field).nullable()
            .optional()
        : field.optional(),
    ]);
  return z.object(Object.fromEntries(fields)) as unknown as ZodType<PatchOf<z.input<S>, K>, PatchOf<z.input<S>, K>>;
}

/** `existing` with the patch over it: a key the patch holds as `null` or `undefined` is removed, a key it leaves out stays. */
export function applyPatch(
  existing: object,
  patch: object,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...existing };
  for (const [
    key,
    value,
  ] of Object.entries(patch)) {
    if (value === null || value === undefined) {
      delete merged[key];
    } else {
      merged[key] = value;
    }
  }
  return merged;
}
