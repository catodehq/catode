import {
  describe,
  expect,
  it,
} from 'vitest';
import { resolveContentUrl } from './bridgeUrl';

describe(
  'resolveContentUrl',
  () => {
    it.each([
      [
        'https://example.com/',
        'ws://127.0.0.1:5100/',
        'https://example.com/',
      ],
      [
        'content/acme/menu.html?a=1',
        'ws://10.0.0.5:5100/',
        'http://10.0.0.5:5100/content/acme/menu.html?a=1',
      ],
      [
        'content/acme/menu.html',
        'wss://signage.example/bridge',
        'https://signage.example/bridge/content/acme/menu.html',
      ],
    ])(
      '%s on %s is %s',
      (
        url,
        bridgeUrl,
        expected,
      ) => {
        expect(resolveContentUrl(
          url,
          bridgeUrl,
        )).toBe(expected);
      },
    );
  },
);
