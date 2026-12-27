import { createMemo } from 'solid-js';
import type { Accessor } from 'solid-js';

/** `current`, with every name that was in `previous` at the place it had there and the new ones after them. */
export function keepPlaces(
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
 * The names in the order of their elements in the document. An element is never moved,
 * because a webview or an iframe that is moved loads its page again; z-index decides what is on top.
 */
export function createPlaces(names: Accessor<readonly string[]>): Accessor<string[]> {
  return createMemo<string[]>(
    (previous) => keepPlaces(
      previous,
      names(),
    ),
    [],
  );
}
