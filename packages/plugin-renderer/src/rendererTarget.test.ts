import {
  describe,
  expect,
  it,
} from 'vitest';
import { isTargetedRenderer } from './rendererTarget';

describe(
  'isTargetedRenderer',
  () => {
    it(
      'is every renderer when the request names none',
      () => {
        expect(isTargetedRenderer(
          {},
          'kitchen',
        )).toBe(true);
        expect(isTargetedRenderer(
          undefined,
          'kitchen',
        )).toBe(true);
      },
    );

    it(
      'is only the named renderer when the request names one',
      () => {
        expect(isTargetedRenderer(
          { renderer: 'kitchen' },
          'kitchen',
        )).toBe(true);
        expect(isTargetedRenderer(
          { renderer: 'lobby' },
          'kitchen',
        )).toBe(false);
      },
    );
  },
);
