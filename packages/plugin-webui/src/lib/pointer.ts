import { createSignal } from 'solid-js';

const query = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : undefined;

const [
  coarse,
  setCoarse,
] = createSignal(query?.matches ?? false);

query?.addEventListener(
  'change',
  (event) => setCoarse(event.matches),
);

/** True when the primary pointer is a finger: a phone or tablet. */
export const hasCoarsePointer = coarse;
