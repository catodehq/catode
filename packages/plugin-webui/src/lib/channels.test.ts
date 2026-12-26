import {
  describe,
  expect,
  it,
} from 'vitest';
import type { Channel } from '@/api/types';
import { channelOptions } from '@/lib/channels';

const channel = (
  name: string,
  provider: string,
): Channel => ({
  name,
  provider,
  url: `https://example.com/${name}`,
  privileged: false,
  interactive: false,
});

const channels = [
  channel(
    'news',
    'managed-channels',
  ),
  channel(
    'menus:lunch',
    'menus',
  ),
];

describe(
  'channelOptions',
  () => {
    it(
      'lists a managed channel without a group and a provided one under its plugin, each with its URL',
      () => {
        expect(channelOptions(channels)).toEqual([
          {
            value: 'news',
            label: 'news',
            note: 'https://example.com/news',
            group: undefined,
          },
          {
            value: 'menus:lunch',
            label: 'lunch',
            note: 'https://example.com/menus:lunch',
            group: 'menus',
          },
        ]);
      },
    );

    it(
      'keeps a current channel that nobody provides as the first option',
      () => {
        expect(channelOptions(
          channels,
          'signs:welcome',
        )[0]).toEqual({
          value: 'signs:welcome',
          label: 'signs:welcome (not available)',
        });
        expect(channelOptions(
          channels,
          'news',
        )).toHaveLength(2);
      },
    );
  },
);
