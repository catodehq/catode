import {
  describe,
  it,
  expect,
} from 'vitest';
import { version } from '../package.json';
import { VERSION } from './index';

describe(
  'catode',
  () => {
    it(
      'exports the version of its package',
      () => {
        expect(VERSION).toBe(version);
      },
    );
  },
);
