import type { FastifyInstance } from 'fastify';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { cmd } from '@/core/command';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { plugin as layersPlugin } from '@/plugins/layers';
import { plugin as lockPlugin } from '@/plugins/lock';
import { plugin as managedChannelsPlugin } from '@/plugins/managed-channels';
import { plugin as outputsPlugin } from '@/plugins/outputs';
import { buildServer } from '@/plugins/rest-api/runtime';
import { provideChannels } from './provideChannels';
import { plugin as channelsPlugin } from './index';

describe(
  'channels a plugin provides',
  () => {
    let harness: TestHarness;
    let api: FastifyInstance;

    const provide = (names: string[]) => provideChannels(
      harness.pluginContextFor('acme'),
      names.map((name) => ({
        name,
        url: `https://acme.example/${name}`,
      })),
    );

    const call = (
      method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      path: string,
      payload?: Record<string, unknown>,
    ) => api.inject({
      method,
      url: `/api/v1${path}`,
      ...(payload === undefined ? {} : { payload }),
    });

    beforeEach(async () => {
      const plugins = [
        channelsPlugin,
        managedChannelsPlugin,
        outputsPlugin,
        layersPlugin,
        lockPlugin,
      ];
      harness = await createTestHarness({
        prefix: 'catode-provided-channels-',
        plugins,
      });
      for (const plugin of plugins) {
        await plugin.onRegister?.(harness.pluginContextFor(plugin.name));
      }
      api = await buildServer(
        harness.pluginContextFor('rest-api'),
        {
          host: '127.0.0.1',
          port: 0,
          cors: false,
          trustProxy: [],
        },
      );
      await call(
        'POST',
        '/managed-channels',
        {
          name: 'news',
          url: 'https://example.com/news',
        },
      );
      provide(['menu']);
    });

    afterEach(async () => {
      await api.close();
      await harness.cleanup();
    });

    it(
      'are listed with the managed ones, each naming its provider',
      async () => {
        const list = (await call(
          'GET',
          '/channels',
        )).json() as {
          name: string;
          provider: string;
        }[];
        expect(list.map(({
          name,
          provider,
        }) => [
          name,
          provider,
        ])).toEqual([
          [
            'news',
            'managed-channels',
          ],
          [
            'acme:menu',
            'acme',
          ],
        ]);
        expect((await call(
          'GET',
          '/channels/acme:menu',
        )).statusCode).toBe(200);
      },
    );

    it(
      'cannot be edited or deleted',
      async () => {
        for (const path of [
          '/channels/acme:menu',
          '/managed-channels/acme:menu',
        ]) {
          for (const method of [
            'PATCH',
            'DELETE',
          ] as const) {
            const response = await call(
              method,
              path,
              method === 'PATCH' ? { url: 'https://evil.example' } : undefined,
            );
            expect(response.statusCode).toBeGreaterThanOrEqual(400);
            expect(response.statusCode).toBeLessThan(500);
          }
        }
        expect(harness.store.slice('channels').get()).toMatchObject({ 'acme:menu': { url: 'https://acme.example/menu' } });
      },
    );

    it(
      'stay on an output while withdrawn, unlike a managed channel that is deleted',
      async () => {
        await call(
          'PUT',
          '/outputs/main/channel',
          { channel: 'acme:menu' },
        );
        await call(
          'PUT',
          '/outputs/side/channel',
          { channel: 'news' },
        );
        provide([]);
        await call(
          'DELETE',
          '/managed-channels/news?force=true',
        );
        expect(harness.store.slice('outputs').get()).toEqual({ main: { channel: 'acme:menu' } });
      },
    );

    it(
      'can be the lock screen, also while they are not provided',
      async () => {
        await harness.settings.update(
          'lock',
          { channel: 'acme:menu' },
        );
        provide([]);
        await harness.commands.execute(cmd(
          'lock',
          {},
        ));
        expect(harness.store.slice('lock').get()).toEqual({
          locked: true,
          channel: 'acme:menu',
        });
      },
    );
  },
);
