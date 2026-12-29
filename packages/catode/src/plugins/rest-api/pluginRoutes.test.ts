import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';
import type { Plugin } from '@/core/plugin';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { z } from '@/core/zod';
import { plugin as authPlugin } from '@/plugins/auth';
import { buildServer } from './runtime';

const REMOTE = '203.0.113.5';

type Api = Awaited<ReturnType<typeof buildServer>>;

const alpha: Plugin = {
  name: 'alpha',
  httpRoutes: (app) => {
    app.addHook(
      'onRequest',
      async (
        _request,
        reply,
      ) => {
        reply.header(
          'x-alpha',
          'yes',
        );
      },
    );
    app.get(
      '/',
      async () => ({ plugin: 'alpha' }),
    );
    app.get(
      '/items/:id',
      async (request) => request.params,
    );
    app.get(
      '/open',
      { config: { public: true } },
      async () => ({ open: true }),
    );
  },
};

const beta: Plugin = {
  name: 'beta',
  httpRoutes: (app) => {
    app.get(
      '/',
      async () => ({ plugin: 'beta' }),
    );
  },
};

const gamma: Plugin<{ greeting: string }> = {
  name: 'gamma',
  configSchema: z.object({ greeting: z.string().default('hello') }),
  httpRoutes: (
    app,
    context,
  ) => {
    app.get(
      '/',
      async () => ({
        plugin: context.pluginName,
        greeting: context.config.greeting,
        component: context.createError({
          name: 'GammaError',
          message: 'x',
        }).component,
      }),
    );
  },
};

describe(
  'rest-api plugin routes',
  () => {
    let harness: TestHarness | undefined;
    let api: Api | undefined;

    const start = async (
      plugins: Plugin[],
      authEnabled = false,
    ): Promise<Api> => {
      harness = await createTestHarness({
        prefix: 'catode-restapi-routes-',
        plugins: authEnabled
          ? [
              authPlugin,
              ...plugins,
            ]
          : plugins,
        configRaw: { auth: { enabled: authEnabled } },
      });
      if (authEnabled) {
        await authPlugin.onRegister?.(harness.pluginContextFor('auth'));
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
      return api;
    };

    afterEach(async () => {
      await api?.close();
      await harness?.cleanup();
      api = undefined;
      harness = undefined;
    });

    it(
      'gives a plugin\'s routes that plugin\'s own context: its name, its config, its error tag',
      async () => {
        harness = await createTestHarness({
          prefix: 'catode-restapi-routes-',
          plugins: [gamma],
          configRaw: { gamma: { greeting: 'hi' } },
        });
        api = await buildServer(
          harness.pluginContextFor('rest-api'),
          {
            host: '127.0.0.1',
            port: 0,
            cors: false,
            trustProxy: [],
          },
        );
        expect((await api.inject({ url: '/api/v1/gamma' })).json()).toEqual({
          plugin: 'gamma',
          greeting: 'hi',
          component: 'plugin:gamma',
        });
      },
    );

    it(
      'serves a plugin\'s routes under /api/v1/<plugin name> and nowhere else',
      async () => {
        const server = await start([alpha]);
        const root = await server.inject({ url: '/api/v1/alpha' });
        expect(root.json()).toEqual({ plugin: 'alpha' });
        const item = await server.inject({ url: '/api/v1/alpha/items/3' });
        expect(item.json()).toEqual({ id: '3' });
        expect((await server.inject({ url: '/items/3' })).statusCode).toBe(404);
        expect((await server.inject({ url: '/api/v1/items/3' })).statusCode).toBe(404);
      },
    );

    it(
      'keeps a hook a plugin adds to that plugin\'s routes',
      async () => {
        const server = await start([
          alpha,
          beta,
        ]);
        expect((await server.inject({ url: '/api/v1/alpha' })).headers['x-alpha']).toBe('yes');
        expect((await server.inject({ url: '/api/v1/beta' })).headers['x-alpha']).toBeUndefined();
        expect((await server.inject({ url: '/api/v1' })).headers['x-alpha']).toBeUndefined();
      },
    );

    it(
      'asks for a credential on a plugin\'s routes when auth is on, except where the route is public',
      async () => {
        const server = await start(
          [alpha],
          true,
        );
        expect((await server.inject({
          url: '/api/v1/alpha',
          remoteAddress: REMOTE,
        })).statusCode).toBe(401);
        expect((await server.inject({
          url: '/api/v1/alpha/open',
          remoteAddress: REMOTE,
        })).statusCode).toBe(200);
      },
    );

    it(
      'refuses a plugin that adds routes under a name the REST API serves itself',
      async () => {
        await expect(start([
          {
            ...beta,
            name: 'settings',
          },
        ])).rejects.toMatchObject({
          name: 'ApiPathTakenError',
          metadata: {
            plugin: 'settings',
            owner: 'rest-api',
            path: '/api/v1/settings',
          },
        });
      },
    );

    it(
      'refuses a resource named like another plugin that adds routes',
      async () => {
        await expect(start([
          alpha,
          {
            name: 'gamma',
            resources: [
              {
                kind: 'singleton',
                name: 'alpha',
                slice: 'gamma',
              },
            ],
          },
        ])).rejects.toMatchObject({
          name: 'ApiPathTakenError',
          metadata: {
            plugin: 'gamma',
            owner: 'alpha',
            path: '/api/v1/alpha',
          },
        });
      },
    );

    it(
      'names the plugin whose routes cannot be added',
      async () => {
        await expect(start([
          {
            name: 'twice',
            httpRoutes: (app) => {
              app.get(
                '/same',
                async () => 1,
              );
              app.get(
                '/same',
                async () => 2,
              );
            },
          },
        ])).rejects.toMatchObject({
          name: 'PluginRoutesFailedError',
          component: 'plugin:twice',
          metadata: { plugin: 'twice' },
        });
      },
    );
  },
);
