import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  bindHost,
  isLoopback,
  runtimeConfig,
  unreachableApiWarning,
} from './serve';

const local = {
  host: '127.0.0.1',
  port: 5040,
};
const exposed = {
  host: '0.0.0.0',
  port: 5040,
};

describe(
  'bindHost',
  () => {
    it(
      'follows rest-api.host when webui.host is unset',
      () => {
        expect(bindHost(
          { port: 5041 },
          local,
        )).toBe('127.0.0.1');
        expect(bindHost(
          { port: 5041 },
          exposed,
        )).toBe('0.0.0.0');
      },
    );

    it(
      'keeps an explicit webui.host',
      () => {
        expect(bindHost(
          {
            host: '127.0.0.1',
            port: 5041,
          },
          exposed,
        )).toBe('127.0.0.1');
      },
    );
  },
);

describe(
  'runtimeConfig',
  () => {
    it(
      'tells the browser whether the gateway is loopback-only',
      () => {
        expect(runtimeConfig(local)).toEqual({
          apiPort: 5040,
          apiLocalOnly: true,
        });
        expect(runtimeConfig({
          host: '192.168.1.20',
          port: 6000,
        })).toEqual({
          apiPort: 6000,
          apiLocalOnly: false,
        });
      },
    );
  },
);

describe(
  'isLoopback',
  () => {
    it(
      'recognises loopback hosts',
      () => {
        expect([
          'localhost',
          '::1',
          '127.0.0.1',
          '127.0.1.1',
        ].every(isLoopback)).toBe(true);
        expect([
          '0.0.0.0',
          '::',
          '192.168.1.20',
        ].some(isLoopback)).toBe(false);
      },
    );
  },
);

describe(
  'unreachableApiWarning',
  () => {
    it(
      'warns only when the UI is exposed and the gateway is not',
      () => {
        expect(unreachableApiWarning(
          '0.0.0.0',
          local,
        )).toContain('rest-api.host is 127.0.0.1');
        expect(unreachableApiWarning(
          '0.0.0.0',
          exposed,
        )).toBeNull();
        expect(unreachableApiWarning(
          '127.0.0.1',
          exposed,
        )).toBeNull();
        expect(unreachableApiWarning(
          '127.0.0.1',
          local,
        )).toBeNull();
      },
    );
  },
);
