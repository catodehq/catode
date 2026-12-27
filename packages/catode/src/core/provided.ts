import type { z } from '@/core/zod';

type Provided = { provider: string };

/** A refinement for the set a plugin provides: no two entries may have the same name. */
export const uniqueNames = (what: string) => (
  definitions: readonly { name: string }[],
  ctx: z.core.$RefinementCtx,
): void => {
  const seen = new Set<string>();
  for (const [
    index,
    { name },
  ] of definitions.entries()) {
    if (seen.has(name)) {
      ctx.addIssue({
        code: 'custom',
        path: [
          index,
          'name',
        ],
        message: `Duplicate ${what} name '${name}'`,
      });
    }
    seen.add(name);
  }
};

/** The entries of `state` that `provider` provided. */
export function providedBy<T extends Provided>(
  state: Readonly<Record<string, T>>,
  provider: string,
): Record<string, T> {
  return Object.fromEntries(Object.entries(state).filter(([
    , entry,
  ]) => entry.provider === provider));
}

/** Makes `entries` the complete set of `provider` in `state`, which is changed in place. */
export function replaceProvided<T extends Provided>(
  state: Record<string, T>,
  provider: string,
  entries: Readonly<Record<string, T>>,
): void {
  for (const [
    name,
    entry,
  ] of Object.entries(state)) {
    if (entry.provider === provider) {
      delete state[name];
    }
  }
  Object.assign(
    state,
    entries,
  );
}
