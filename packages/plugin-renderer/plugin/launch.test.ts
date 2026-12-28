import {
  describe,
  expect,
  it,
} from 'vitest';
import { loadConfig } from '../src/config';
import {
  electronArgs,
  localBridgeUrl,
} from './launch';
import type { RendererSettings } from './launch';

const settings: RendererSettings = {
  name: 'kitchen-tv',
  'reconnect-ms': 2500,
  fullscreen: true,
  kiosk: false,
  width: 1280,
  height: 720,
  devtools: false,
  splash: true,
};

// Electron's argv is [binary, script, ...flags].
const parsedByMain = (args: string[]): ReturnType<typeof loadConfig> => loadConfig([
  'electron',
  'main.cjs',
  ...args,
]);

describe(
  'electronArgs',
  () => {
    it(
      'produces flags the Electron main process reads back as the same settings',
      () => {
        expect(parsedByMain(electronArgs(
          settings,
          'ws://10.0.0.5:5100/',
        ))).toEqual({
          bridgeUrl: 'ws://10.0.0.5:5100/',
          rendererName: 'kitchen-tv',
          reconnectMs: 2500,
          fullscreen: true,
          kiosk: false,
          width: 1280,
          height: 720,
          devtools: false,
          splash: true,
        });
      },
    );

    it(
      'carries the token, windowed mode, kiosk, devtools and no splash when set',
      () => {
        expect(parsedByMain(electronArgs(
          {
            ...settings,
            token: 's3cret',
            fullscreen: false,
            kiosk: true,
            devtools: true,
            splash: false,
          },
          'ws://127.0.0.1:5100/',
        ))).toMatchObject({
          token: 's3cret',
          fullscreen: false,
          kiosk: true,
          devtools: true,
          splash: false,
        });
      },
    );
  },
);

describe(
  'localBridgeUrl',
  () => {
    it(
      'uses loopback when the bridge listens on every interface',
      () => {
        expect(localBridgeUrl({
          host: '0.0.0.0',
          port: 5100,
        })).toBe('ws://127.0.0.1:5100/');
        expect(localBridgeUrl({
          host: '::',
          port: 6100,
        })).toBe('ws://127.0.0.1:6100/');
      },
    );

    it(
      'uses the address the bridge is bound to otherwise',
      () => {
        expect(localBridgeUrl({
          host: '127.0.0.1',
          port: 5100,
        })).toBe('ws://127.0.0.1:5100/');
        expect(localBridgeUrl({
          host: '192.168.1.20',
          port: 5100,
        })).toBe('ws://192.168.1.20:5100/');
        expect(localBridgeUrl({
          host: '::1',
          port: 5100,
        })).toBe('ws://[::1]:5100/');
      },
    );
  },
);
