import {
  createMemo,
  For,
} from 'solid-js';
import { createPlaces } from '@/renderer/places';
import { rankByOrder } from '@/renderer/rankByOrder';
import { state } from '@/renderer/store';
import { Layer } from './Layer';

export function Layers() {
  const names = createPlaces(() => Object.keys(state.layers));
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
