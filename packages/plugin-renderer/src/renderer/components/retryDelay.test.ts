import {
  describe,
  expect,
  it,
} from 'vitest';
import { retryDelayMs } from './retryDelay';

describe(
  'retryDelayMs',
  () => {
    it(
      'waits one second after the first failure and twice as long after each further one',
      () => {
        expect([
          1,
          2,
          3,
          4,
          5,
        ].map(retryDelayMs)).toEqual([
          1_000,
          2_000,
          4_000,
          8_000,
          16_000,
        ]);
      },
    );

    it(
      'never waits longer than thirty seconds',
      () => {
        expect(retryDelayMs(6)).toBe(30_000);
        expect(retryDelayMs(5_000)).toBe(30_000);
      },
    );
  },
);
