import {
  describe,
  it,
  expect,
} from 'vitest';
import { version } from '../package.json';
import {
  VERSION,
  gatewayClient,
} from './index';

describe(
  'catode',
  () => {
    it(
      'exports the version of its package',
      () => {
        expect(VERSION).toBe(version);
      },
    );

    it(
      'exports the client a plugin\'s CLI tool calls the running gateway with',
      async () => {
        const gateway = await gatewayClient([]);
        expect(gateway.request).toBeTypeOf('function');
      },
    );
  },
);
