import {
  describe,
  expect,
  it,
} from 'vitest';
import type {
  Layer,
  LayersState,
} from '@catode/catode/wire';
import { layerMessage } from './message';
import { rankLayers } from './rank';

const layer = (
  name: string,
  fields: Partial<Layer> = {},
): Layer => ({
  name,
  provider: name.split(':')[0] ?? '',
  page: 'content/x/',
  level: 'normal',
  order: 0,
  x: 0,
  y: 0,
  width: 100,
  height: 100,
  interactive: false,
  ...fields,
});

const byName = (layers: Layer[]): LayersState => Object.fromEntries(layers.map((entry) => [
  entry.name,
  entry,
]));

describe(
  'rankLayers',
  () => {
    it(
      'counts each level on its own, by order and then by name',
      () => {
        expect(rankLayers(byName([
          layer(
            'notifications:toasts',
            { order: 5 },
          ),
          layer('pairing:code'),
          layer('badge:name'),
          layer(
            'lock:channel',
            {
              level: 'cover',
              order: 1,
            },
          ),
          layer(
            'lock:backdrop',
            { level: 'cover' },
          ),
          layer(
            'alarm:banner',
            { level: 'alert' },
          ),
        ]))).toEqual({
          'badge:name': 0,
          'pairing:code': 1,
          'notifications:toasts': 2,
          'lock:backdrop': 0,
          'lock:channel': 1,
          'alarm:banner': 0,
        });
      },
    );
  },
);

describe(
  'layerMessage',
  () => {
    const synced = {
      alarm: { message: 'Fire drill' },
      lock: { locked: true },
      channels: {},
    };

    it(
      'holds the env and only the slices the layer names',
      () => {
        expect(layerMessage(
          {
            env: { colour: 'red' },
            slices: [
              'alarm',
              'lock',
            ],
          },
          synced,
        )).toEqual({
          env: { colour: 'red' },
          state: {
            alarm: { message: 'Fire drill' },
            lock: { locked: true },
          },
        });
      },
    );

    it(
      'leaves out a slice the gateway does not send',
      () => {
        expect(layerMessage(
          {
            slices: [
              'lock',
              'weather',
            ],
          },
          synced,
        )).toEqual({
          env: {},
          state: { lock: { locked: true } },
        });
      },
    );
  },
);
