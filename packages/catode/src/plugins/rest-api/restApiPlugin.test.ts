import {
  mkdir,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { z } from 'zod';
import type {
  CleanupFunction,
  Plugin,
} from '@/core/plugin';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { plugin as certsPlugin } from '@/plugins/certs';
import { plugin as channelsPlugin } from '@/plugins/channels';
import { plugin as cronPlugin } from '@/plugins/cron';
import { plugin as hostInfoPlugin } from '@/plugins/host-info';
import { plugin as layersPlugin } from '@/plugins/layers';
import { plugin as layoutsPlugin } from '@/plugins/layouts';
import { plugin as lockPlugin } from '@/plugins/lock';
import { plugin as managedChannelsPlugin } from '@/plugins/managed-channels';
import { plugin as outputsPlugin } from '@/plugins/outputs';
import { plugin as screenshotsPlugin } from '@/plugins/screenshots';
import { trackIntervals } from '@/test-fixtures/trackIntervals';
import { version } from '../../../package.json';
import { buildServer } from './runtime';

// A 1x1 transparent PNG.
const TINY_PNG_BASE64
  = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

async function setupHarness(cors = false): Promise<{
  harness: TestHarness;
  api: Awaited<ReturnType<typeof buildServer>>;
}> {
  const dataPlugins = [
    channelsPlugin,
    managedChannelsPlugin,
    outputsPlugin,
    layoutsPlugin,
    screenshotsPlugin,
    hostInfoPlugin,
    certsPlugin,
    cronPlugin,
    layersPlugin,
    lockPlugin,
  ];
  const harness = await createTestHarness({
    prefix: 'catode-restapi-',
    plugins: dataPlugins,
    deviceName: 'rest-test-host',
    configRaw: { labels: ['lobby'] },
  });

  for (const plugin of dataPlugins) {
    await plugin.onRegister?.(harness.pluginContextFor(plugin.name));
  }
  await screenshotsPlugin.onStart?.(harness.pluginContextFor('screenshots'));

  const api = await buildServer(
    harness.pluginContextFor('rest-api'),
    {
      host: '127.0.0.1',
      port: 0,
      cors,
      trustProxy: [],
    },
  );
  return {
    harness,
    api,
  };
}

describe(
  'RestApiPlugin',
  () => {
    let harness: TestHarness | undefined;
    let api: Awaited<ReturnType<typeof buildServer>> | undefined;

    beforeEach(() => {
      harness = undefined;
      api = undefined;
    });

    afterEach(async () => {
      if (api) {
        await api.close();
      }
      if (harness) {
        await harness.cleanup();
      }
    });

    it(
      'CORS preflight permits PATCH/PUT/DELETE, not just the safelisted methods',
      async () => {
        const setup = await setupHarness(true);
        harness = setup.harness;
        api = setup.api;

        const response = await api.inject({
          method: 'OPTIONS',
          url: '/api/v1/managed-channels/anything',
          headers: {
            origin: 'http://localhost:5173',
            'access-control-request-method': 'PATCH',
          },
        });

        expect(response.statusCode).toBe(204);
        const allowMethods = response.headers['access-control-allow-methods'];
        expect(allowMethods).toContain('PATCH');
        expect(allowMethods).toContain('PUT');
        expect(allowMethods).toContain('DELETE');
      },
    );

    it(
      'GET /api/v1 returns device info',
      async () => {
        const setup = await setupHarness();
        harness = setup.harness;
        api = setup.api;

        const response = await api.inject({
          method: 'GET',
          url: '/api/v1',
        });
        expect(response.statusCode).toBe(200);
        const body = response.json() as {
          name: string;
          labels: string[];
          hostname: string;
          uptime: number;
          networks: Record<string, unknown>;
        };
        expect(body.name).toBe('rest-test-host');
        expect(body.labels).toEqual(['lobby']);
        expect(typeof body.hostname).toBe('string');
        expect(typeof body.uptime).toBe('number');
        expect(typeof body.networks).toBe('object');
        expect(response.json()).toMatchObject({
          version,
          access: { via: 'open' },
        });
      },
    );

    it(
      'GET /api/v1/host-info returns the host-info slice (singleton resource)',
      async () => {
        const setup = await setupHarness();
        harness = setup.harness;
        api = setup.api;

        const response = await api.inject({
          method: 'GET',
          url: '/api/v1/host-info',
        });
        expect(response.statusCode).toBe(200);
        const body = response.json() as {
          cpu: { arch?: string;
            cores?: number; } | null;
        };
        expect(body.cpu?.arch).toBeTruthy();
        expect(body.cpu?.cores).toBeGreaterThan(0);
      },
    );

    describe(
      'channels',
      () => {
        const sample = {
          name: 'news',
          url: 'https://example.com/news',
        };

        it(
          'GET empty list returns []',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'GET',
              url: '/api/v1/managed-channels',
            });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toEqual([]);
          },
        );

        it(
          'POST creates a channel, returns 201 with the channel body',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'POST',
              url: '/api/v1/managed-channels',
              payload: sample,
            });
            expect(response.statusCode).toBe(201);
            expect(response.json()).toMatchObject(sample);
          },
        );

        it(
          'GET /channels/:name returns the channel',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            await api.inject({
              method: 'POST',
              url: '/api/v1/managed-channels',
              payload: sample,
            });
            const response = await api.inject({
              method: 'GET',
              url: '/api/v1/managed-channels/news',
            });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toMatchObject(sample);
          },
        );

        it(
          'GET unknown channel returns 404 with structured error',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'GET',
              url: '/api/v1/managed-channels/missing',
            });
            expect(response.statusCode).toBe(404);
            const body = response.json() as { error: { statusCode: number;
              name: string; }; };
            expect(body.error.statusCode).toBe(404);
            expect(body.error.name).toBe('NotFoundError');
          },
        );

        it(
          'POST duplicate name returns 409 (AlreadyExists)',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            await api.inject({
              method: 'POST',
              url: '/api/v1/managed-channels',
              payload: sample,
            });
            const response = await api.inject({
              method: 'POST',
              url: '/api/v1/managed-channels',
              payload: sample,
            });
            expect(response.statusCode).toBe(409);
            const body = response.json() as { error: { name: string } };
            expect(body.error.name).toBe('ChannelAlreadyExistsError');
          },
        );

        it(
          'PATCH updates url and preserves other fields',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            await api.inject({
              method: 'POST',
              url: '/api/v1/managed-channels',
              payload: {
                ...sample,
                variables: { foo: 1 },
              },
            });
            const response = await api.inject({
              method: 'PATCH',
              url: '/api/v1/managed-channels/news',
              payload: { url: 'https://example.com/new' },
            });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toMatchObject({
              name: 'news',
              url: 'https://example.com/new',
              variables: { foo: 1 },
            });
          },
        );

        it(
          'PATCH with null removes a field the channel does not require',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            await api.inject({
              method: 'POST',
              url: '/api/v1/managed-channels',
              payload: {
                ...sample,
                script: 'document.title = 1',
                variables: { foo: 1 },
              },
            });
            const response = await api.inject({
              method: 'PATCH',
              url: '/api/v1/managed-channels/news',
              payload: {
                script: null,
                variables: null,
              },
            });
            expect(response.statusCode).toBe(200);
            const channel = response.json() as Record<string, unknown>;
            expect(channel).toMatchObject({
              name: 'news',
              url: sample.url,
            });
            expect(channel).not.toHaveProperty('script');
            expect(channel).not.toHaveProperty('variables');
          },
        );

        it(
          'PATCH with null for a field the channel requires is a 400 that names the field',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            await api.inject({
              method: 'POST',
              url: '/api/v1/managed-channels',
              payload: sample,
            });
            const response = await api.inject({
              method: 'PATCH',
              url: '/api/v1/managed-channels/news',
              payload: { url: null },
            });
            expect(response.statusCode).toBe(400);
            const body = response.json() as { error: { issues: { path: string[] }[] } };
            expect(body.error.issues.map((issue) => issue.path.join('.'))).toEqual(['url']);
          },
        );

        it(
          'DELETE returns 204 and removes the channel',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            await api.inject({
              method: 'POST',
              url: '/api/v1/managed-channels',
              payload: sample,
            });
            const del = await api.inject({
              method: 'DELETE',
              url: '/api/v1/managed-channels/news',
            });
            expect(del.statusCode).toBe(204);
            expect(del.body).toBe('');
            const list = await api.inject({
              method: 'GET',
              url: '/api/v1/managed-channels',
            });
            expect(list.json()).toEqual([]);
          },
        );

        it(
          'POST with invalid body returns 400',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'POST',
              url: '/api/v1/managed-channels',
              payload: { name: 'bad' }, // missing url
            });
            expect(response.statusCode).toBe(400);
            const body = response.json() as { error: { statusCode: number } };
            expect(body.error.statusCode).toBe(400);
          },
        );
      },
    );

    describe(
      'outputs',
      () => {
        const baseChannel = {
          name: 'channel-a',
          url: 'https://example.com/a',
        };

        async function seed(setup: Awaited<ReturnType<typeof setupHarness>>): Promise<void> {
          await setup.api.inject({
            method: 'POST',
            url: '/api/v1/managed-channels',
            payload: baseChannel,
          });
        }

        it(
          'PUT /outputs/main/channel assigns a channel (display)',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            await seed(setup);
            const response = await api.inject({
              method: 'PUT',
              url: '/api/v1/outputs/main/channel',
              payload: { channel: 'channel-a' },
            });
            expect(response.statusCode).toBe(204);

            const get = await api.inject({
              method: 'GET',
              url: '/api/v1/outputs/main',
            });
            expect(get.statusCode).toBe(200);
            expect(get.json()).toMatchObject({
              name: 'main',
              channel: 'channel-a',
            });
          },
        );

        it(
          'PUT with duration routes to outputs:flash',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            await seed(setup);
            const response = await api.inject({
              method: 'PUT',
              url: '/api/v1/outputs/main/channel',
              payload: {
                channel: 'channel-a',
                duration: '10s',
              },
            });
            expect(response.statusCode).toBe(204);
            const list = await api.inject({
              method: 'GET',
              url: '/api/v1/outputs',
            });
            const outputs = list.json() as Array<{ name: string }>;
            expect(outputs.find((s) => s.name === 'flash:main')).toBeDefined();
          },
        );

        it(
          'PUT with channel:null clears (display)',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            await seed(setup);
            await api.inject({
              method: 'PUT',
              url: '/api/v1/outputs/main/channel',
              payload: { channel: 'channel-a' },
            });
            const clear = await api.inject({
              method: 'PUT',
              url: '/api/v1/outputs/main/channel',
              payload: { channel: null },
            });
            expect(clear.statusCode).toBe(204);
            const get = await api.inject({
              method: 'GET',
              url: '/api/v1/outputs/main',
            });
            expect(get.statusCode).toBe(404);
            expect(get.json()).toEqual({
              error: {
                name: 'OutputNotFoundError',
                code: 'output_not_found',
                message: 'Output \'main\' not displaying anything',
                statusCode: 404,
              },
            });
          },
        );

        it(
          'PUT with channel:null + duration is rejected (400)',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            await seed(setup);
            const response = await api.inject({
              method: 'PUT',
              url: '/api/v1/outputs/main/channel',
              payload: {
                channel: null,
                duration: '10s',
              },
            });
            expect(response.statusCode).toBe(400);
          },
        );

        it(
          'GET /outputs/:name/channel matches GET /outputs/:name minus name field',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            await seed(setup);
            await api.inject({
              method: 'PUT',
              url: '/api/v1/outputs/main/channel',
              payload: { channel: 'channel-a' },
            });
            const channel = await api.inject({
              method: 'GET',
              url: '/api/v1/outputs/main/channel',
            });
            expect(channel.statusCode).toBe(200);
            expect(channel.json()).toEqual({ channel: 'channel-a' });
          },
        );
      },
    );

    describe(
      'cron',
      () => {
        it(
          'CRUD round-trip',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const created = await api.inject({
              method: 'POST',
              url: '/api/v1/cron',
              payload: {
                name: 'nightly',
                schedule: '0 3 * * *',
                command: { 'outputs:refresh': { output: 'main' } },
              },
            });
            expect(created.statusCode).toBe(201);
            expect(created.json()).toEqual({
              name: 'nightly',
              schedule: '0 3 * * *',
              command: { 'outputs:refresh': { output: 'main' } },
              enabled: true,
            });

            const list = await api.inject({
              method: 'GET',
              url: '/api/v1/cron',
            });
            expect(list.json().map((cron: { name: string }) => cron.name)).toEqual(['nightly']);

            const patched = await api.inject({
              method: 'PATCH',
              url: '/api/v1/cron/nightly',
              payload: { enabled: false },
            });
            expect(patched.statusCode).toBe(200);
            expect(patched.json()).toMatchObject({ enabled: false });

            const deleted = await api.inject({
              method: 'DELETE',
              url: '/api/v1/cron/nightly',
            });
            expect(deleted.statusCode).toBe(204);
          },
        );

        it(
          'PATCH of a disabled cron that does not name enabled leaves it disabled',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            await api.inject({
              method: 'POST',
              url: '/api/v1/cron',
              payload: {
                name: 'nightly',
                schedule: '0 3 * * *',
                command: { 'outputs:refresh': { output: 'main' } },
                enabled: false,
              },
            });
            const response = await api.inject({
              method: 'PATCH',
              url: '/api/v1/cron/nightly',
              payload: { description: 'Every night' },
            });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toMatchObject({
              description: 'Every night',
              enabled: false,
            });
          },
        );

        it(
          'rejects an invalid schedule with 400',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'POST',
              url: '/api/v1/cron',
              payload: {
                name: 'broken',
                schedule: 'not a cron',
                command: { 'outputs:refresh': { output: 'main' } },
              },
            });
            expect(response.statusCode).toBe(400);
          },
        );
      },
    );

    describe(
      'lock',
      () => {
        it(
          'GET /lock reflects lock/unlock commands',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const initial = await api.inject({
              method: 'GET',
              url: '/api/v1/lock',
            });
            expect(initial.statusCode).toBe(200);
            expect(initial.json()).toEqual({ locked: false });

            await harness.commands.execute({ lock: {} });
            const locked = await api.inject({
              method: 'GET',
              url: '/api/v1/lock',
            });
            expect(locked.json()).toMatchObject({ locked: true });

            await harness.commands.execute({ unlock: {} });
            const unlocked = await api.inject({
              method: 'GET',
              url: '/api/v1/lock',
            });
            expect(unlocked.json()).toEqual({ locked: false });
          },
        );
      },
    );

    describe(
      'layouts',
      () => {
        const corner = {
          x: 80,
          y: 80,
          width: 20,
          height: 20,
        };

        it(
          'CRUD round-trip',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const created = await api.inject({
              method: 'POST',
              url: '/api/v1/layouts',
              payload: {
                name: 'badge',
                areas: { corner },
              },
            });
            expect(created.statusCode).toBe(201);
            expect(created.json()).toEqual({
              name: 'badge',
              visible: true,
              order: 0,
              areas: {
                corner: {
                  ...corner,
                  output: 'corner',
                },
              },
            });

            const list = await api.inject({
              method: 'GET',
              url: '/api/v1/layouts',
            });
            expect(list.json().map((layout: { name: string }) => layout.name).sort()).toEqual([
              'badge',
              'main',
            ]);

            const patched = await api.inject({
              method: 'PATCH',
              url: '/api/v1/layouts/badge',
              payload: {
                order: 2,
                areas: {
                  full: {
                    x: 0,
                    y: 0,
                    width: 100,
                    height: 100,
                    output: 'main',
                  },
                },
              },
            });
            expect(patched.statusCode).toBe(200);
            expect(patched.json()).toMatchObject({
              order: 2,
              areas: {
                full: {
                  width: 100,
                  output: 'main',
                },
              },
            });
            expect(patched.json().areas.corner).toBeUndefined();

            const deleted = await api.inject({
              method: 'DELETE',
              url: '/api/v1/layouts/badge',
            });
            expect(deleted.statusCode).toBe(204);
          },
        );

        it(
          'GET unknown layout returns 404',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'GET',
              url: '/api/v1/layouts/missing',
            });
            expect(response.statusCode).toBe(404);
          },
        );
      },
    );

    describe(
      'settings',
      () => {
        it(
          'GET returns values + schemas keyed by plugin',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const { z } = await import('zod');
            harness.settings
              .forPlugin('demo')
              .register(z.object({
                color: z.enum([
                  'red',
                  'blue',
                ]).default('red'),
              }));

            const response = await api.inject({
              method: 'GET',
              url: '/api/v1/settings',
            });
            expect(response.statusCode).toBe(200);
            const body = response.json() as {
              values: Record<string, { color: string }>;
              schemas: Record<string, unknown>;
            };
            expect(body.values.demo?.color).toBe('red');
            expect(body.schemas.demo).toBeDefined();
          },
        );

        it(
          'PATCH applies a patch to a plugin',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const { z } = await import('zod');
            harness.settings
              .forPlugin('demo')
              .register(z.object({
                color: z.enum([
                  'red',
                  'blue',
                ]).default('red'),
              }));
            const response = await api.inject({
              method: 'PATCH',
              url: '/api/v1/settings',
              payload: { demo: { color: 'blue' } },
            });
            expect(response.statusCode).toBe(200);
            const body = response.json() as { values: { demo: { color: string } } };
            expect(body.values.demo.color).toBe('blue');
          },
        );

        it(
          'PATCH with invalid value bubbles up as 400 via settings error',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const { z } = await import('zod');
            harness.settings
              .forPlugin('demo')
              .register(z.object({
                color: z.enum([
                  'red',
                  'blue',
                ]).default('red'),
              }));
            const response = await api.inject({
              method: 'PATCH',
              url: '/api/v1/settings',
              payload: { demo: { color: 'green' } },
            });
            expect(response.statusCode).toBe(400);
          },
        );

        it(
          'PATCH with a setting that does not exist answers 400 and names it',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            harness.settings
              .forPlugin('demo')
              .register(z.object({ color: z.string().default('red') }));
            const response = await api.inject({
              method: 'PATCH',
              url: '/api/v1/settings',
              payload: { demo: { colour: 'blue' } },
            });
            expect(response.statusCode).toBe(400);
            expect(response.json()).toMatchObject({
              error: {
                code: 'settings_invalid',
                message: 'Invalid settings for \'demo\': Unknown key: \'colour\'',
                issues: [
                  {
                    in: 'body',
                    path: [],
                    message: 'Unknown key: \'colour\'',
                  },
                ],
              },
            });
          },
        );

        it(
          'PATCH for a plugin without settings returns 404',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'PATCH',
              url: '/api/v1/settings',
              payload: { ghost: { color: 'green' } },
            });
            expect(response.statusCode).toBe(404);
            expect(response.json()).toMatchObject({ error: { code: 'unknown_settings' } });
          },
        );
      },
    );

    describe(
      'screenshots',
      () => {
        it(
          'GET unknown screenshot id returns 404',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'GET',
              url: '/api/v1/screenshots/nonexistent',
            });
            expect(response.statusCode).toBe(404);
            expect(response.json()).toEqual({
              error: {
                name: 'ScreenshotNotFoundError',
                code: 'screenshot_not_found',
                message: 'Screenshot \'nonexistent\' not found',
                statusCode: 404,
              },
            });
          },
        );

        it(
          'GET /screenshots/latest returns 404 when no main renderer has captured',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'GET',
              url: '/api/v1/screenshots/latest',
            });
            expect(response.statusCode).toBe(404);
            const body = response.json() as { error: { message: string } };
            expect(body.error.message).toContain('main');
          },
        );

        it(
          'GET /screenshots/latest returns the newest PNG for renderer main',
          async () => {
            const fresh = await createTestHarness({
              prefix: 'catode-restapi-latest-',
              plugins: [
                channelsPlugin,
                managedChannelsPlugin,
                outputsPlugin,
                layoutsPlugin,
                screenshotsPlugin,
              ],
            });
            harness = fresh;
            const shotsDir = join(
              fresh.dataDir,
              'screenshots',
              'main',
            );
            await mkdir(
              shotsDir,
              { recursive: true },
            );
            const older = '2026-05-24T09-00-00-000Z';
            const newer = '2026-05-24T10-00-00-000Z';
            for (const stem of [
              older,
              newer,
            ]) {
              await writeFile(
                join(
                  shotsDir,
                  `${stem}.png`,
                ),
                Buffer.from(
                  TINY_PNG_BASE64,
                  'base64',
                ),
              );
              await writeFile(
                join(
                  shotsDir,
                  `${stem}.thumb.png`,
                ),
                Buffer.from(
                  TINY_PNG_BASE64,
                  'base64',
                ),
              );
            }

            for (const plugin of [
              channelsPlugin,
              managedChannelsPlugin,
              outputsPlugin,
              layoutsPlugin,
              screenshotsPlugin,
            ]) {
              await plugin.onRegister?.(fresh.pluginContextFor(plugin.name));
            }
            await screenshotsPlugin.onStart?.(fresh.pluginContextFor('screenshots'));

            api = await buildServer(
              fresh.pluginContextFor('rest-api'),
              {
                host: '127.0.0.1',
                port: 0,
                cors: false,
                trustProxy: [],
              },
            );

            const response = await api.inject({
              method: 'GET',
              url: '/api/v1/screenshots/latest',
            });
            expect(response.statusCode).toBe(200);
            expect(response.headers['content-type']).toBe('image/png');
            expect(Number(response.headers['content-length'])).toBe(Buffer.from(
              TINY_PNG_BASE64,
              'base64',
            ).byteLength);

            expect(fresh.queries.read('screenshots:latest')?.takenAt).toBe('2026-05-24T10:00:00.000Z');
            const thumb = await api.inject({
              method: 'GET',
              url: '/api/v1/screenshots/latest/thumb',
            });
            expect(thumb.statusCode).toBe(200);
            expect(thumb.headers['content-type']).toBe('image/png');
          },
        );

        it(
          'GET /screenshots/latest/thumb returns 404 when no main renderer has captured',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'GET',
              url: '/api/v1/screenshots/latest/thumb',
            });
            expect(response.statusCode).toBe(404);
          },
        );

        it(
          'GET /screenshots/:renderer/latest returns the named renderer\'s newest',
          async () => {
            const fresh = await createTestHarness({
              prefix: 'catode-restapi-latest-named-',
              plugins: [
                channelsPlugin,
                managedChannelsPlugin,
                outputsPlugin,
                layoutsPlugin,
                screenshotsPlugin,
              ],
            });
            harness = fresh;
            const shotsDir = join(
              fresh.dataDir,
              'screenshots',
              'kitchen',
            );
            await mkdir(
              shotsDir,
              { recursive: true },
            );
            const stem = '2026-05-24T12-00-00-000Z';
            await writeFile(
              join(
                shotsDir,
                `${stem}.png`,
              ),
              Buffer.from(
                TINY_PNG_BASE64,
                'base64',
              ),
            );
            await writeFile(
              join(
                shotsDir,
                `${stem}.thumb.png`,
              ),
              Buffer.from(
                TINY_PNG_BASE64,
                'base64',
              ),
            );

            for (const plugin of [
              channelsPlugin,
              managedChannelsPlugin,
              outputsPlugin,
              layoutsPlugin,
              screenshotsPlugin,
            ]) {
              await plugin.onRegister?.(fresh.pluginContextFor(plugin.name));
            }
            await screenshotsPlugin.onStart?.(fresh.pluginContextFor('screenshots'));

            api = await buildServer(
              fresh.pluginContextFor('rest-api'),
              {
                host: '127.0.0.1',
                port: 0,
                cors: false,
                trustProxy: [],
              },
            );

            const response = await api.inject({
              method: 'GET',
              url: '/api/v1/screenshots/kitchen/latest',
            });
            expect(response.statusCode).toBe(200);
            expect(response.headers['content-type']).toBe('image/png');

            const thumb = await api.inject({
              method: 'GET',
              url: '/api/v1/screenshots/kitchen/latest/thumb',
            });
            expect(thumb.statusCode).toBe(200);
            expect(thumb.headers['content-type']).toBe('image/png');

            const missing = await api.inject({
              method: 'GET',
              url: '/api/v1/screenshots/nobody/latest',
            });
            expect(missing.statusCode).toBe(404);
            expect(missing.json()).toEqual({
              error: {
                name: 'ScreenshotNotFoundError',
                code: 'screenshot_not_found',
                message: 'No screenshots for renderer \'nobody\'',
                statusCode: 404,
              },
            });

            const missingThumb = await api.inject({
              method: 'GET',
              url: '/api/v1/screenshots/nobody/latest/thumb',
            });
            expect(missingThumb.statusCode).toBe(404);
          },
        );

        it(
          'GET /screenshots/:renderer/latest rejects invalid renderer names',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'GET',
              url: '/api/v1/screenshots/..%2Fescape/latest',
            });
            // 400 or 404: either way no path traversal.
            expect([
              400,
              404,
            ]).toContain(response.statusCode);
          },
        );
      },
    );

    describe(
      'commands',
      () => {
        it(
          'POST /commands executes a command (200)',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'POST',
              url: '/api/v1/commands',
              payload: {
                'managed-channels:create': {
                  name: 'cli-channel',
                  url: 'https://example.com',
                },
              },
            });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toStrictEqual({ ok: true });
            const list = await api.inject({
              method: 'GET',
              url: '/api/v1/managed-channels',
            });
            expect(list.json()).toHaveLength(1);
          },
        );

        it(
          'POST /commands answers with what the command returned',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            harness.commands.register({
              name: 'test:answer',
              schema: z.object({ question: z.string() }),
              handler: ({ question }) => ({
                question,
                answer: 42,
              }),
            });
            const response = await api.inject({
              method: 'POST',
              url: '/api/v1/commands',
              payload: { 'test:answer': { question: 'everything' } },
            });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toStrictEqual({
              ok: true,
              result: {
                question: 'everything',
                answer: 42,
              },
            });
          },
        );

        it(
          'POST /commands with unknown command returns 404',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'POST',
              url: '/api/v1/commands',
              payload: { 'unknown:command': {} },
            });
            expect(response.statusCode).toBe(404);
            const body = response.json() as { error: { name: string } };
            expect(body.error.name).toBe('UnknownCommandError');
          },
        );

        it(
          'POST /commands with bad args returns 400',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'POST',
              url: '/api/v1/commands',
              payload: { 'managed-channels:create': { name: 'foo' } }, // missing url
            });
            expect(response.statusCode).toBe(400);
          },
        );
      },
    );

    describe(
      'error format',
      () => {
        it(
          'shape is { error: { name, code, message, statusCode } }',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'GET',
              url: '/api/v1/managed-channels/nothing',
            });
            expect(response.statusCode).toBe(404);
            const body = response.json() as {
              error: {
                name: string;
                code: string;
                message: string;
                statusCode: number;
              };
            };
            expect(body.error.name).toBe('NotFoundError');
            expect(body.error.code).toBe('not_found');
            expect(body.error.statusCode).toBe(404);
            expect(typeof body.error.message).toBe('string');
          },
        );

        it(
          'AppError messages strip the [Component] prefix',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            await api.inject({
              method: 'POST',
              url: '/api/v1/managed-channels',
              payload: {
                name: 'dup',
                url: 'https://example.com',
              },
            });
            const response = await api.inject({
              method: 'POST',
              url: '/api/v1/managed-channels',
              payload: {
                name: 'dup',
                url: 'https://example.com',
              },
            });
            const body = response.json() as { error: { message: string } };
            expect(body.error.message).toBe('Channel \'dup\' already exists');
          },
        );

        it(
          'a request that fails its schema names each field in issues',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'POST',
              url: '/api/v1/managed-channels',
              payload: {
                name: 'bad name',
                url: 'nope',
              },
            });
            expect(response.statusCode).toBe(400);
            expect(response.json()).toEqual({
              error: {
                name: 'InvalidRequestError',
                code: 'invalid_request',
                message: expect.stringContaining('url: Invalid URL') as string,
                statusCode: 400,
                issues: [
                  {
                    in: 'body',
                    path: ['name'],
                    message: expect.any(String) as string,
                  },
                  {
                    in: 'body',
                    path: ['url'],
                    message: 'Invalid URL',
                  },
                ],
              },
            });
          },
        );

        it(
          'a record key that fails its schema reports what that schema said',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const area = {
              x: 0,
              y: 0,
              width: 100,
              height: 100,
            };
            const viaRoute = await api.inject({
              method: 'POST',
              url: '/api/v1/layouts',
              payload: {
                name: 'split',
                areas: { 'bad name': area },
              },
            });
            const viaCommand = await api.inject({
              method: 'POST',
              url: '/api/v1/commands',
              payload: {
                'layouts:create': {
                  name: 'split',
                  areas: { 'bad name': area },
                },
              },
            });
            for (const response of [
              viaRoute,
              viaCommand,
            ]) {
              const body = response.json() as { error: { issues: unknown[] } };
              expect(response.statusCode).toBe(400);
              expect(body.error.issues).toEqual([
                {
                  in: 'body',
                  path: [
                    'areas',
                    'bad name',
                  ],
                  message: expect.stringContaining('area name must be lower-case letters and digits') as string,
                },
              ]);
            }
          },
        );

        it(
          'command args that fail their schema name each field in issues',
          async () => {
            const setup = await setupHarness();
            harness = setup.harness;
            api = setup.api;
            const response = await api.inject({
              method: 'POST',
              url: '/api/v1/commands',
              payload: {
                'outputs:display': {
                  output: 'bad name',
                  channel: 'news',
                },
              },
            });
            expect(response.statusCode).toBe(400);
            const body = response.json() as {
              error: {
                name: string;
                message: string;
                issues: unknown[];
              };
            };
            expect(body.error.name).toBe('InvalidCommandArgsError');
            expect(body.error.message).toMatch(/^Invalid args for command 'outputs:display': output: /);
            expect(body.error.issues).toEqual([
              {
                in: 'body',
                path: ['output'],
                message: expect.any(String) as string,
              },
            ]);
          },
        );
      },
    );

    describe(
      'resource validation',
      () => {
        const bogusPlugin: Plugin = {
          name: 'bogus',
          resources: [
            {
              name: 'bogus',
              slice: 'ghost',
              key: 'id',
              commands: { create: 'bogus:create' },
            },
          ],
        };
        const config = {
          host: '127.0.0.1',
          port: 0,
          cors: false,
          trustProxy: [],
        };

        it(
          'has registered the cleanup that closes the server by the time a resource makes it throw',
          async () => {
            const h = await createTestHarness({
              prefix: 'catode-restapi-val-',
              plugins: [bogusPlugin],
            });
            const cleanups: CleanupFunction[] = [];
            const {
              started,
              cleared,
            } = trackIntervals();
            try {
              await expect(buildServer(
                {
                  ...h.pluginContextFor('rest-api'),
                  onCleanup: (cleanup) => {
                    cleanups.push(cleanup);
                  },
                },
                config,
              )).rejects.toThrow(/slice 'ghost'/);
              expect(started.length).toBeGreaterThan(0);
              expect(cleanups).toHaveLength(1);
              await cleanups[0]?.();
              expect(started.filter((timer) => !cleared.includes(timer))).toEqual([]);
            } finally {
              vi.restoreAllMocks();
              await h.cleanup();
            }
          },
        );

        it(
          'throws when a resource names an unregistered slice',
          async () => {
            const h = await createTestHarness({
              prefix: 'catode-restapi-val-',
              plugins: [bogusPlugin],
            });
            try {
              await expect(buildServer(
                h.pluginContextFor('rest-api'),
                config,
              )).rejects.toThrow(/slice 'ghost'/);
            } finally {
              await h.cleanup();
            }
          },
        );

        it(
          'throws when a resource names an unregistered command',
          async () => {
            const h = await createTestHarness({
              prefix: 'catode-restapi-val-',
              plugins: [bogusPlugin],
            });
            h.store.register({
              name: 'ghost',
              initialState: {},
              persistent: false,
              reducer: (state) => state,
            });
            try {
              await expect(buildServer(
                h.pluginContextFor('rest-api'),
                config,
              )).rejects.toThrow(/command 'bogus:create'/);
            } finally {
              await h.cleanup();
            }
          },
        );
      },
    );
  },
);
