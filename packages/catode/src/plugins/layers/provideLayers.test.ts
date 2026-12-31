import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { PluginContext } from '@/core/plugin';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { fakeLogger } from '@/test-fixtures/fakeLogger';
import { provideLayers } from './provideLayers';
import type { LayersState } from './types';
import { plugin as layersPlugin } from './index';

describe(
  'provideLayers',
  () => {
    let harness: TestHarness;

    beforeEach(async () => {
      harness = await createTestHarness({
        prefix: 'catode-provide-layers-',
        plugins: [layersPlugin],
      });
      await layersPlugin.onRegister?.(harness.pluginContextFor('layers'));
    });

    afterEach(() => harness.cleanup());

    const list = () => harness.store.slice<LayersState>('layers').get();

    it(
      'is what the layers plugin provides as its method `provide`',
      () => {
        const alarm = harness.pluginContextFor('alarm');
        alarm.methods.layers.provide(
          alarm,
          [
            {
              name: 'banner',
              page: 'banner/',
            },
          ],
        );
        expect(Object.keys(list())).toEqual(['alarm:banner']);
      },
    );

    it(
      'stores a layer under the plugin\'s name with every default filled in',
      () => {
        provideLayers(
          harness.pluginContextFor('alarm'),
          [
            {
              name: 'banner',
              page: 'banner/',
            },
          ],
        );
        expect(list()).toEqual({
          'alarm:banner': {
            name: 'alarm:banner',
            provider: 'alarm',
            page: 'content/alarm/banner/',
            level: 'normal',
            order: 0,
            x: 0,
            y: 0,
            width: 100,
            height: 100,
            interactive: false,
          },
        });
      },
    );

    it(
      'replaces the plugin\'s own set and leaves other providers alone',
      () => {
        provideLayers(
          harness.pluginContextFor('pairing'),
          [
            {
              name: 'code',
              page: 'code.html',
            },
          ],
        );
        const alarm = harness.pluginContextFor('alarm');
        provideLayers(
          alarm,
          [
            {
              name: 'banner',
              page: 'banner/',
            },
            {
              name: 'siren',
              page: 'siren/',
              level: 'alert',
            },
          ],
        );
        provideLayers(
          alarm,
          [
            {
              name: 'siren',
              page: 'siren/',
              level: 'alert',
            },
          ],
        );
        expect(Object.keys(list()).sort()).toEqual([
          'alarm:siren',
          'pairing:code',
        ]);

        provideLayers(
          alarm,
          [],
        );
        expect(Object.keys(list())).toEqual(['pairing:code']);
      },
    );

    describe(
      'a slice a layer names',
      () => {
        let alarm: PluginContext;

        beforeEach(() => {
          alarm = {
            ...harness.pluginContextFor('alarm'),
            logger: fakeLogger(),
          };
        });

        const provideBanner = (
          slices: string[],
          variables?: Record<string, unknown>,
        ) => {
          provideLayers(
            alarm,
            [
              {
                name: 'banner',
                page: 'banner/',
                slices,
                variables,
              },
            ],
          );
        };

        it(
          'is warned about when it exists and no plugin sends it to renderers',
          () => {
            provideBanner(['settings']);
            expect(alarm.logger.warn).toHaveBeenCalledExactlyOnceWith(
              {
                layer: 'alarm:banner',
                slice: 'settings',
              },
              expect.stringContaining('rendererSlices'),
            );
          },
        );

        it(
          'is warned about once, however often the layer is provided again',
          () => {
            provideBanner(['settings']);
            provideBanner(['settings']);
            provideBanner(
              ['settings'],
              { colour: 'red' },
            );
            expect(alarm.logger.warn).toHaveBeenCalledOnce();
          },
        );

        it(
          'passes without a warning when renderers receive it',
          () => {
            provideBanner(['layers']);
            expect(alarm.logger.warn).not.toHaveBeenCalled();
          },
        );

        it(
          'passes without a warning when no such slice exists, as on a gateway without its plugin',
          () => {
            provideBanner(['lock']);
            expect(alarm.logger.warn).not.toHaveBeenCalled();
          },
        );
      },
    );

    it(
      'emits nothing when the set is the one already provided',
      () => {
        const alarm = harness.pluginContextFor('alarm');
        const layers = [
          {
            name: 'banner',
            page: 'banner/',
            variables: { colour: 'red' },
            slices: ['alarm'],
          },
        ];
        provideLayers(
          alarm,
          layers,
        );
        const before = list();
        const onProvided = vi.fn();
        harness.bus.on(
          'layers:provided',
          onProvided,
        );
        provideLayers(
          alarm,
          structuredClone(layers),
        );
        expect(onProvided).not.toHaveBeenCalled();
        expect(list()).toBe(before);
      },
    );

    it(
      'keeps a channel layer\'s channel by name',
      () => {
        provideLayers(
          harness.pluginContextFor('lock'),
          [
            {
              name: 'channel',
              level: 'cover',
              channel: 'acme:idle',
              variables: { city: 'Bern' },
            },
          ],
        );
        expect(list()['lock:channel']).toMatchObject({
          channel: 'acme:idle',
          variables: { city: 'Bern' },
          level: 'cover',
        });
        expect(list()['lock:channel']).not.toHaveProperty('page');
      },
    );

    it.each([
      [
        'a full URL',
        'https://example.com/banner',
      ],
      [
        'a path from the server\'s root',
        '/banner',
      ],
      [
        'a path that leaves the plugin\'s content',
        '../lock/screen/',
      ],
    ])(
      'refuses a page that is %s',
      (
        _what,
        page,
      ) => {
        expect(() => provideLayers(
          harness.pluginContextFor('alarm'),
          [
            {
              name: 'banner',
              page,
            },
          ],
        )).toThrow(/Plugin 'alarm' provides invalid layers: 0\.page: .* is not a path relative to the plugin's own content/);
        expect(list()).toEqual({});
      },
    );

    it.each([
      [
        'neither a page nor a channel',
        { name: 'banner' },
        /set exactly one of `page` and `channel`/,
      ],
      [
        'both a page and a channel',
        {
          name: 'banner',
          page: 'banner/',
          channel: 'menu',
        },
        /set exactly one of `page` and `channel`/,
      ],
      [
        'slices for a channel',
        {
          name: 'banner',
          channel: 'menu',
          slices: ['alarm'],
        },
        /0\.slices: only a page receives slices/,
      ],
      [
        'a level the renderer does not have',
        {
          name: 'banner',
          page: 'banner/',
          level: 'top',
        },
        /0\.level/,
      ],
      [
        'a name that breaks the name rule',
        {
          name: 'Banner',
          page: 'banner/',
        },
        /0\.name: layer name must be/,
      ],
    ])(
      'refuses a layer with %s',
      (
        _what,
        layer,
        message,
      ) => {
        expect(() => provideLayers(
          harness.pluginContextFor('alarm'),
          [layer as never],
        )).toThrow(message);
      },
    );

    it(
      'refuses two layers with one name',
      () => {
        expect(() => provideLayers(
          harness.pluginContextFor('alarm'),
          [
            {
              name: 'banner',
              page: 'a/',
            },
            {
              name: 'banner',
              page: 'b/',
            },
          ],
        )).toThrow(/1\.name: Duplicate layer name 'banner'/);
      },
    );
  },
);
