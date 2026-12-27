import {
  createMemo,
  For,
} from 'solid-js';
import { rankByOrder } from '@/renderer/rankByOrder';
import { state } from '@/renderer/store';
import { Layer } from './Layer';

export function Layers() {
  // A layer keeps its place among the elements: one that is moved loads its page again.
  const names = createMemo<string[]>(
    (previous) => [
      ...previous.filter((name) => name in state.layers),
      ...Object.keys(state.layers).filter((name) => !previous.includes(name)),
    ],
    [],
  );
  const ranks = createMemo(() => rankByOrder(Object.values(state.layers)));

  return (
    <For each={names()}>
      {(name) => (
        <Layer
          name={name}
          rank={ranks()[name] ?? 0}
        />
      )}
    </For>
  );
}
