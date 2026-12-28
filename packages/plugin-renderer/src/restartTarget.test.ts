import {
  describe,
  expect,
  it,
} from 'vitest';
import { isRestartTarget } from './restartTarget';

describe(
  'isRestartTarget',
  () => {
    it(
      'is every renderer when the request names none',
      () => {
        expect(isRestartTarget(
          {},
          'kitchen',
        )).toBe(true);
        expect(isRestartTarget(
          undefined,
          'kitchen',
        )).toBe(true);
      },
    );

    it(
      'is only the named renderer when the request names one',
      () => {
        expect(isRestartTarget(
          { renderer: 'kitchen' },
          'kitchen',
        )).toBe(true);
        expect(isRestartTarget(
          { renderer: 'lobby' },
          'kitchen',
        )).toBe(false);
      },
    );
  },
);
