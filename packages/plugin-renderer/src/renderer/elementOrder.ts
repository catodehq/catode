import { createMemo } from 'solid-js';
import type { Accessor } from 'solid-js';

/** `current` in the order of `previous`: the names that were there keep their order, and the new ones follow them. */
export function nextElementOrder(
  previous: readonly string[],
  current: readonly string[],
): string[] {
  const present = new Set(current);
  const kept = previous.filter((name) => present.has(name));
  const known = new Set(kept);
  return [
    ...kept,
    ...current.filter((name) => !known.has(name)),
  ];
}

/**
 * The order in which to render the elements of `names`. It only ever changes by a name being
 * removed or added at the end, so no element is moved: a webview or an iframe that is moved
 * loads its page again. What is on top is decided by z-index, never by this order.
 */
export function createElementOrder(names: Accessor<readonly string[]>): Accessor<string[]> {
  return createMemo<string[]>(
    (previous) => nextElementOrder(
      previous,
      names(),
    ),
    [],
  );
}
