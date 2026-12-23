import {
  describe,
  expect,
  it,
} from 'vitest';
import { resolveChannelUrl } from './bridgeUrl';

describe(
  'resolveChannelUrl',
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
        expect(resolveChannelUrl(
          url,
          bridgeUrl,
        )).toBe(expected);
      },
    );
  },
);
