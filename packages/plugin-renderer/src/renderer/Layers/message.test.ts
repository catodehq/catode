import {
  describe,
  expect,
  it,
} from 'vitest';
import { layerMessage } from './message';

describe(
  'layerMessage',
  () => {
    const synced = {
      alarm: { message: 'Fire drill' },
      lock: { locked: true },
      channels: {},
    };

    it(
      'holds the variables and only the slices the layer names',
      () => {
        expect(layerMessage(
          {
            variables: { colour: 'red' },
            slices: [
              'alarm',
              'lock',
            ],
          },
          synced,
        )).toEqual({
          variables: { colour: 'red' },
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
          variables: {},
          state: { lock: { locked: true } },
        });
      },
    );
  },
);
