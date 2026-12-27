import {
  createMemo,
  For,
} from 'solid-js';
import { state } from '@/renderer/store';
import { Layer } from './Layer';
import { rankLayers } from './rank';

export function Layers() {
  const names = createMemo(() => Object.keys(state.layers).sort());
  const ranks = createMemo(() => rankLayers(state.layers));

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
