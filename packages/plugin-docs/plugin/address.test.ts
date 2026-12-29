import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  bindHost,
  docsAddress,
} from './address';

const local = { host: '127.0.0.1' };
const exposed = { host: '0.0.0.0' };

describe(
  'bindHost',
  () => {
    it(
      'follows the host of the REST API when docs.host is unset',
      () => {
        expect(bindHost(
          { port: 5042 },
          local,
        )).toBe('127.0.0.1');
        expect(bindHost(
          { port: 5042 },
          exposed,
        )).toBe('0.0.0.0');
      },
    );

    it(
      'keeps an explicit docs.host',
      () => {
        expect(bindHost(
          {
            host: '127.0.0.1',
            port: 5042,
          },
          exposed,
        )).toBe('127.0.0.1');
        expect(bindHost(
          {
            host: '0.0.0.0',
            port: 5042,
          },
          undefined,
        )).toBe('0.0.0.0');
      },
    );

    it(
      'is loopback while the REST API is disabled and docs.host is unset',
      () => {
        expect(bindHost(
          { port: 5042 },
          undefined,
        )).toBe('127.0.0.1');
      },
    );
  },
);

describe(
  'docsAddress',
  () => {
    it(
      'states the host the tool binds to, as a page a person opens',
      () => {
        expect(docsAddress(
          { port: 5042 },
          exposed,
        )).toEqual({
          name: 'site',
          title: 'Documentation',
          protocol: 'http',
          host: '0.0.0.0',
          port: 5042,
          ui: true,
          order: 1,
        });
      },
    );
  },
);
