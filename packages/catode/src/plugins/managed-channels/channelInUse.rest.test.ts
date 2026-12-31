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
import { plugin as channelsPlugin } from '@/plugins/channels';
import { plugin as layersPlugin } from '@/plugins/layers';
import { plugin as lockPlugin } from '@/plugins/lock';
import { plugin as outputsPlugin } from '@/plugins/outputs';
import { buildServer } from '@/plugins/rest-api/runtime';
import { plugin as managedChannelsPlugin } from './index';

describe(
  'deleting a channel that is in use',
  () => {
    let harness: TestHarness | undefined;
    let api: FastifyInstance | undefined;

    const remove = (query = '') => api!.inject({
      method: 'DELETE',
      url: `/api/v1/managed-channels/news${query}`,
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
        prefix: 'catode-channel-in-use-',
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
      for (const name of [
        'news',
        'clock',
      ]) {
        await harness.commands.execute(cmd(
          'managed-channels:create',
          {
            name,
            url: `https://example.com/${name}`,
          },
        ));
      }
    });

    afterEach(async () => {
      await api?.close();
      await harness?.cleanup();
    });

    it(
      'deletes a channel nothing shows',
      async () => {
        expect((await remove()).statusCode).toBe(204);
      },
    );

    it(
      'refuses with every place that shows it, and changes nothing',
      async () => {
        await harness!.commands.execute(cmd(
          'outputs:display',
          {
            output: 'main',
            channel: 'news',
          },
        ));
        await harness!.commands.execute(cmd(
          'outputs:flash',
          {
            output: 'side',
            channel: 'news',
            duration: '1h',
          },
        ));
        await harness!.settings.update(
          'lock',
          { channel: 'news' },
        );

        const response = await remove();

        expect(response.statusCode).toBe(409);
        expect(response.json().error).toMatchObject({
          name: 'CommandRefusedError',
          code: 'command_refused',
          message: 'Refused: channel \'news\' is on output \'main\', output \'side\' as a flash; '
            + 'channel \'news\' is the lock screen\'s channel',
        });
        expect(harness!.store.slice('channels').get()).toHaveProperty('news');
      },
    );

    it(
      'with force, deletes it and removes it from where it was shown',
      async () => {
        await harness!.commands.execute(cmd(
          'outputs:display',
          {
            output: 'main',
            channel: 'news',
            variables: { city: 'Bern' },
          },
        ));
        await harness!.commands.execute(cmd(
          'outputs:display',
          {
            output: 'side',
            channel: 'clock',
          },
        ));
        await harness!.commands.execute(cmd(
          'outputs:flash',
          {
            output: 'side',
            channel: 'news',
            duration: '1h',
          },
        ));
        await harness!.settings.update(
          'lock',
          {
            channel: 'news',
            variables: { theme: 'dark' },
          },
        );
        await harness!.commands.execute(cmd(
          'lock',
          {},
        ));

        expect((await remove('?force=true')).statusCode).toBe(204);

        expect(harness!.store.slice('channels').get()).not.toHaveProperty('news');
        expect(harness!.store.slice('outputs').get()).toEqual({ side: { channel: 'clock' } });
        expect(harness!.store.slice('lock').get()).toEqual({ locked: true });
        await expect.poll(() => harness!.settings.get('lock')).toEqual({});
      },
    );

    it(
      'rejects a force value that is not a boolean',
      async () => {
        expect((await remove('?force=yes')).statusCode).toBe(400);
      },
    );
  },
);
