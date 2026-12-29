import {
  mkdir,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import websocket from '@fastify/websocket';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import {
  Content,
  serveDirectory,
} from '@/core/content';
import type { ContentRoutes } from '@/core/content';
import type { HttpServer } from '@/core/http';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { z } from '@/core/zod';
import { mountContent } from './runtime';

describe(
  'plugin content',
  () => {
    let harness: TestHarness;
    let app: FastifyInstance;
    let directory: string;

    const mount = async (routes: Record<string, ContentRoutes>) => {
      for (const [
        plugin,
        mounted,
      ] of Object.entries(routes)) {
        harness.pluginContextFor(plugin).content.mount(mounted);
      }
      await mountContent(
        app as unknown as HttpServer,
        harness.pluginContextFor('renderer-bridge'),
      );
    };

    const get = (url: string) => app.inject({
      method: 'GET',
      url,
    });

    beforeEach(async () => {
      harness = await createTestHarness({ prefix: 'catode-content-' });
      app = Fastify();
      await app.register(websocket);
      directory = join(
        harness.dataDir,
        'content',
      );
      await mkdir(directory);
      await writeFile(
        join(
          directory,
          'menu.html',
        ),
        '<h1>Menu</h1>',
      );
      await writeFile(
        join(
          directory,
          '.env',
        ),
        'SECRET=1',
      );
      await writeFile(
        join(
          harness.dataDir,
          'outside.txt',
        ),
        'private',
      );
    });

    afterEach(async () => {
      await app.close();
      await harness.cleanup();
    });

    it(
      'serves a directory next to routes, under the plugin\'s name',
      async () => {
        await mount({
          acme: async (scope) => {
            await serveDirectory(
              scope,
              directory,
            );
            scope.get(
              '/menu.json',
              async () => ({ soup: 'leek' }),
            );
          },
        });
        const page = await get('/content/acme/menu.html');
        expect(page.statusCode).toBe(200);
        expect(page.headers['content-type']).toMatch(/text\/html/);
        expect(page.body).toBe('<h1>Menu</h1>');
        expect((await get('/content/acme/menu.json')).json()).toEqual({ soup: 'leek' });
      },
    );

    it.each([
      '/content/acme/.env',
      '/content/acme/../outside.txt',
      '/content/acme/%2e%2e/outside.txt',
      '/content/acme/%2e%2e%2foutside.txt',
      '/content/other/menu.html',
    ])(
      'does not serve %s',
      async (url) => {
        await mount({
          acme: (scope) => serveDirectory(
            scope,
            directory,
          ),
        });
        const response = await get(url);
        expect(response.statusCode).toBeGreaterThanOrEqual(400);
        expect(response.body).not.toMatch(/SECRET|private/);
      },
    );

    it(
      'keeps one plugin\'s hooks away from another\'s routes, and validates with Zod',
      async () => {
        await mount({
          acme: (scope) => {
            scope.addHook(
              'onRequest',
              async (
                _request,
                reply,
              ) => reply.code(418).send(),
            );
            scope.get(
              '/a',
              async () => 'a',
            );
          },
          brand: (scope) => {
            scope.get(
              '/b/:count',
              { schema: { params: z.object({ count: z.coerce.number() }) } },
              async (request) => ({ doubled: request.params.count * 2 }),
            );
          },
        });
        expect((await get('/content/acme/a')).statusCode).toBe(418);
        expect((await get('/content/brand/b/21')).json()).toEqual({ doubled: 42 });
        expect((await get('/content/brand/b/x')).statusCode).toBe(400);
      },
    );

    it(
      'carries a WebSocket route',
      async () => {
        await mount({
          acme: (scope) => {
            scope.get(
              '/live',
              { websocket: true },
              (socket) => {
                socket.on(
                  'message',
                  (message: Buffer) => socket.send(`echo ${message.toString()}`),
                );
              },
            );
          },
        });
        await app.ready();
        const socket = await app.injectWS('/content/acme/live');
        const answer = new Promise((resolve) => {
          socket.once(
            'message',
            (message: Buffer) => resolve(message.toString()),
          );
        });
        socket.send('hi');
        expect(await answer).toBe('echo hi');
        socket.terminate();
      },
    );

    it(
      'has no caller to run a command as: request.commands.execute says so',
      async () => {
        let refusal: unknown;
        await mount({
          acme: (scope) => {
            scope.post(
              '/reset',
              async (request) => {
                refusal = await request.commands.execute({ 'acme:reset': {} }).catch((error: unknown) => error);
                return {};
              },
            );
          },
        });
        await app.inject({
          method: 'POST',
          url: '/content/acme/reset',
        });
        expect(refusal).toMatchObject({
          name: 'ContentCommandUnavailableError',
          component: 'plugin:renderer-bridge',
        });
      },
    );

    it(
      'blames the plugin whose content cannot be mounted',
      async () => {
        await expect(mount({
          acme: (scope) => serveDirectory(
            scope,
            join(
              directory,
              'missing',
            ),
          ),
        })).rejects.toThrow(/Content of plugin 'acme' cannot be served: .*missing' does not exist/);
      },
    );

    it(
      'refuses a second mount and one after setup',
      () => {
        const content = new Content();
        const acme = content.forPlugin('acme');
        acme.mount(() => undefined);
        expect(() => acme.mount(() => undefined)).toThrow(/twice/);
        content.seal();
        expect(() => content.forPlugin('late').mount(() => undefined)).toThrow(/onRegister/);
      },
    );
  },
);
