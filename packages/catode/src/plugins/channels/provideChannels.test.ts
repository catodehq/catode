import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { provideChannels } from './provideChannels';
import type { ChannelsState } from './types';
import { plugin as channelsPlugin } from './index';

const channel = (name: string) => ({
  name,
  url: `https://example.com/${name}`,
});

describe(
  'provideChannels',
  () => {
    let harness: TestHarness;

    beforeEach(async () => {
      harness = await createTestHarness({ prefix: 'catode-provide-channels-' });
      await channelsPlugin.onRegister?.(harness.pluginContextFor('channels'));
    });

    afterEach(() => harness.cleanup());

    const list = () => harness.store.slice<ChannelsState>('channels').get();

    it(
      'is what the channels plugin provides as its method `provide`',
      () => {
        const acme = harness.pluginContextFor('acme');
        acme.methods.channels.provide(
          acme,
          [channel('menu')],
        );
        expect(Object.keys(list())).toEqual(['acme:menu']);
      },
    );

    it(
      'prefixes each channel with the plugin name and records the provider',
      () => {
        provideChannels(
          harness.pluginContextFor('acme'),
          [channel('menu')],
        );
        expect(list()).toEqual({
          'acme:menu': {
            name: 'acme:menu',
            url: 'https://example.com/menu',
            privileged: false,
            interactive: false,
            provider: 'acme',
          },
        });
      },
    );

    it(
      'replaces the plugin\'s own set and leaves other providers alone',
      () => {
        provideChannels(
          harness.pluginContextFor('brand'),
          [channel('lock')],
        );
        const acme = harness.pluginContextFor('acme');
        provideChannels(
          acme,
          [
            channel('menu'),
            channel('lobby'),
          ],
        );
        provideChannels(
          acme,
          [channel('cafeteria')],
        );
        expect(Object.keys(list()).sort()).toEqual([
          'acme:cafeteria',
          'brand:lock',
        ]);

        provideChannels(
          acme,
          [],
        );
        expect(Object.keys(list())).toEqual(['brand:lock']);
      },
    );

    it(
      'emits nothing when the set has not changed',
      () => {
        const acme = harness.pluginContextFor('acme');
        const onProvided = vi.fn();
        harness.bus.on(
          'channels:provided',
          onProvided,
        );
        provideChannels(
          acme,
          [channel('menu')],
        );
        provideChannels(
          acme,
          [channel('menu')],
        );
        expect(onProvided).toHaveBeenCalledTimes(1);
      },
    );

    it.each([
      [
        'a name with a colon',
        [channel('acme:menu')],
        /0\.name/,
      ],
      [
        'a duplicate name',
        [
          channel('menu'),
          channel('menu'),
        ],
        /Duplicate channel name 'menu'/,
      ],
    ])(
      'refuses %s and keeps the previous set',
      (
        _case,
        channels,
        message,
      ) => {
        const acme = harness.pluginContextFor('acme');
        provideChannels(
          acme,
          [channel('lobby')],
        );
        expect(() => provideChannels(
          acme,
          channels,
        )).toThrow(message);
        expect(Object.keys(list())).toEqual(['acme:lobby']);
      },
    );

    it.each([
      [
        'https://example.com/x?y#z',
        'https://example.com/x?y#z',
      ],
      [
        'menu.html',
        'content/acme/menu.html',
      ],
      [
        './menus/lunch.html?lang=de#soup',
        'content/acme/menus/lunch.html?lang=de#soup',
      ],
    ])(
      'takes the URL %s as %s',
      (
        url,
        expected,
      ) => {
        provideChannels(
          harness.pluginContextFor('acme'),
          [
            {
              name: 'menu',
              url,
            },
          ],
        );
        expect(list()['acme:menu']?.url).toBe(expected);
      },
    );

    it.each([
      '/menu.html',
      '../brand/menu.html',
      '//evil.example/menu.html',
    ])(
      'refuses the URL %s, which leaves the plugin\'s content',
      (url) => {
        expect(() => provideChannels(
          harness.pluginContextFor('acme'),
          [
            {
              name: 'menu',
              url,
            },
          ],
        )).toThrow(/relative to the plugin's own content/);
      },
    );

    it(
      'lets one plugin provide bare names, and refuses a second even while the first has none',
      () => {
        provideChannels(
          harness.pluginContextFor('managed-channels'),
          [],
          { prefix: false },
        );
        expect(() => provideChannels(
          harness.pluginContextFor('acme'),
          [channel('news')],
          { prefix: false },
        )).toThrow(/'managed-channels' already does/);

        provideChannels(
          harness.pluginContextFor('managed-channels'),
          [channel('news')],
          { prefix: false },
        );
        expect(Object.keys(list())).toEqual(['news']);
      },
    );
  },
);
