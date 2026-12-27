import {
  createMemo,
  For,
} from 'solid-js';
import { createElementOrder } from '@/renderer/elementOrder';
import { rankByOrder } from '@/renderer/rankByOrder';
import { state } from '@/renderer/store';
import { Layer } from './Layer';

export function Layers() {
  const names = createElementOrder(() => Object.keys(state.layers));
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
