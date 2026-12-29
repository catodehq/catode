import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { z } from 'zod';
import type { CommandRegistry } from '@/core/command';
import type { EventBus } from '@/core/events';
import type { PluginContext } from '@/core/plugin';
import type { Settings } from '@/core/settings';
import type { Store } from '@/core/storage';
import { createReducer } from '@/core/storage';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';
import { buildServer } from './runtime';

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'devtest:bumped': { by: number };
    'devtest:emitted': { value: string };
  }
}

type TestState = { count: number };

const buildContext = async (): Promise<{
  context: PluginContext;
  bus: EventBus;
  store: Store;
  commands: CommandRegistry;
  settings: Settings;
  dataDir: string;
}> => {
  const harness = await createTestHarness({ prefix: 'catode-devhttp-' });

  harness.store.register<TestState>({
    name: 'counter',
    initialState: { count: 0 },
    reducer: createReducer<TestState>({
      'devtest:bumped': (
        state,
        { by },
      ) => {
        state.count += by;
      },
    }),
  });

  harness.commands.register({
    name: 'devtest:bump',
    description: 'Bump the test counter',
    schema: z.object({ by: z.number().int().default(1) }),
    handler: (args) => {
      harness.bus.emit(
        'devtest:bumped',
        { by: args.by },
      );
    },
  });

  return {
    context: harness.pluginContextFor('dev-http'),
    bus: harness.bus,
    store: harness.store,
    commands: harness.commands,
    settings: harness.settings,
    dataDir: harness.dataDir,
  };
};

describe(
  'DevHttpPlugin',
  () => {
    let dataDir: string;

    beforeEach(() => {
      dataDir = '';
    });

    afterEach(async () => {
      if (dataDir) {
        await removeTestDataDir(dataDir);
      }
    });

    it(
      'GET /state returns the full snapshot',
      async () => {
        const harness = await buildContext();
        dataDir = harness.dataDir;
        const app = buildServer(harness.context);
        const response = await app.inject({
          method: 'GET',
          url: '/state',
        });
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual({
          counter: { count: 0 },
          scheduler: {},
          settings: {},
        });
        await app.close();
      },
    );

    it(
      'GET /state/:slice returns one slice',
      async () => {
        const harness = await buildContext();
        dataDir = harness.dataDir;
        const app = buildServer(harness.context);
        const response = await app.inject({
          method: 'GET',
          url: '/state/counter',
        });
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual({ count: 0 });
        await app.close();
      },
    );

    it(
      'GET /state pretty-prints with 2-space indent and recursively sorted keys',
      async () => {
        const harness = await buildContext();
        dataDir = harness.dataDir;
        harness.store.register<{ z: number;
          a: number; }>({
          name: 'alpha',
          initialState: {
            z: 9,
            a: 1,
          },
          reducer: (state) => state,
        });
        const app = buildServer(harness.context);
        const response = await app.inject({
          method: 'GET',
          url: '/state',
        });
        expect(response.statusCode).toBe(200);
        expect(response.headers['content-type']).toContain('application/json');
        expect(response.body).toBe([
          '{',
          '  "alpha": {',
          '    "a": 1,',
          '    "z": 9',
          '  },',
          '  "counter": {',
          '    "count": 0',
          '  },',
          '  "scheduler": {},',
          '  "settings": {}',
          '}',
        ].join('\n'));
        await app.close();
      },
    );

    it(
      'GET /state/:slice returns 404 for unknown slice',
      async () => {
        const harness = await buildContext();
        dataDir = harness.dataDir;
        const app = buildServer(harness.context);
        const response = await app.inject({
          method: 'GET',
          url: '/state/missing',
        });
        expect(response.statusCode).toBe(404);
        expect(response.json()).toEqual({
          error: 'Slice \'missing\' not found',
        });
        await app.close();
      },
    );

    it(
      'GET /commands lists registered commands with descriptions and JSON Schema',
      async () => {
        const harness = await buildContext();
        dataDir = harness.dataDir;
        const app = buildServer(harness.context);
        const response = await app.inject({
          method: 'GET',
          url: '/commands',
        });
        expect(response.statusCode).toBe(200);
        const body = response.json() as Array<{
          name: string;
          description?: string;
          schema: { type: string;
            properties?: Record<string, unknown>; };
        }>;
        expect(body.map((command) => command.name)).toEqual([
          'settings:set',
          'scheduler:cancel',
          'devtest:bump',
        ]);
        const bump = body.find((command) => command.name === 'devtest:bump');
        expect(bump?.description).toBe('Bump the test counter');
        expect(bump?.schema.type).toBe('object');
        expect(bump?.schema.properties).toHaveProperty('by');
        await app.close();
      },
    );

    it(
      'POST /commands executes the command, mutating state',
      async () => {
        const harness = await buildContext();
        dataDir = harness.dataDir;
        const app = buildServer(harness.context);
        const response = await app.inject({
          method: 'POST',
          url: '/commands',
          payload: { 'devtest:bump': { by: 5 } },
        });
        expect(response.statusCode).toBe(200);
        expect(response.json()).toStrictEqual({ ok: true });
        expect(harness.store.slice<TestState>('counter').get()).toEqual({
          count: 5,
        });
        await app.close();
      },
    );

    it(
      'POST /commands answers with what the command returned',
      async () => {
        const harness = await buildContext();
        dataDir = harness.dataDir;
        harness.commands.register({
          name: 'devtest:answer',
          schema: z.object({}),
          handler: () => ({ answer: 42 }),
        });
        const app = buildServer(harness.context);
        const response = await app.inject({
          method: 'POST',
          url: '/commands',
          payload: { 'devtest:answer': {} },
        });
        expect(response.statusCode).toBe(200);
        expect(response.json()).toStrictEqual({
          ok: true,
          result: { answer: 42 },
        });
        await app.close();
      },
    );

    it(
      'POST /commands returns 400 with error message for unknown command',
      async () => {
        const harness = await buildContext();
        dataDir = harness.dataDir;
        const app = buildServer(harness.context);
        const response = await app.inject({
          method: 'POST',
          url: '/commands',
          payload: { 'devtest:unknown': {} },
        });
        expect(response.statusCode).toBe(400);
        expect(response.json()).toMatchObject({
          error: expect.stringContaining('Unknown command') as string,
        });
        await app.close();
      },
    );

    it(
      'POST /commands returns 400 for invalid args',
      async () => {
        const harness = await buildContext();
        dataDir = harness.dataDir;
        const app = buildServer(harness.context);
        const response = await app.inject({
          method: 'POST',
          url: '/commands',
          payload: { 'devtest:bump': { by: 'not-a-number' } },
        });
        expect(response.statusCode).toBe(400);
        expect(response.json()).toMatchObject({
          error: expect.stringContaining('Invalid args') as string,
        });
        await app.close();
      },
    );

    it(
      'POST /events emits the event on the bus',
      async () => {
        const harness = await buildContext();
        dataDir = harness.dataDir;
        const app = buildServer(harness.context);
        let received: { value: string } | undefined;
        harness.bus.on(
          'devtest:emitted',
          (payload) => {
            received = payload;
          },
        );
        const response = await app.inject({
          method: 'POST',
          url: '/events',
          payload: {
            name: 'devtest:emitted',
            payload: { value: 'hello' },
          },
        });
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual({ ok: true });
        expect(received).toEqual({ value: 'hello' });
        await app.close();
      },
    );

    it(
      'rejects malformed event body with 400',
      async () => {
        const harness = await buildContext();
        dataDir = harness.dataDir;
        const app = buildServer(harness.context);
        const response = await app.inject({
          method: 'POST',
          url: '/events',
          payload: { wrong: 'shape' },
        });
        expect(response.statusCode).toBe(400);
        await app.close();
      },
    );

    it(
      'error responses are also pretty-printed and key-sorted',
      async () => {
        const harness = await buildContext();
        dataDir = harness.dataDir;
        const app = buildServer(harness.context);
        const response = await app.inject({
          method: 'POST',
          url: '/events',
          payload: {},
        });
        expect(response.statusCode).toBe(400);
        expect(response.body.split('\n').length).toBeGreaterThan(1);
        expect(response.body).toMatch(/^\{\n {2}"code":/);
        const codePos = response.body.indexOf('"code"');
        const errorPos = response.body.indexOf('"error"');
        const statusPos = response.body.indexOf('"statusCode"');
        expect(codePos).toBeLessThan(errorPos);
        expect(errorPos).toBeLessThan(statusPos);
        await app.close();
      },
    );

    describe(
      'settings routes',
      () => {
        const screenSchema = z.object({
          rotation: z.enum([
            '0',
            '90',
            '180',
            '270',
          ]).default('0'),
          label: z.string().default('main'),
        });

        it(
          'GET /settings returns every registered plugin\'s effective values',
          async () => {
            const harness = await buildContext();
            dataDir = harness.dataDir;
            harness.settings.forPlugin('screen').register(screenSchema);
            const app = buildServer(harness.context);

            const response = await app.inject({
              method: 'GET',
              url: '/settings',
            });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toEqual({
              screen: {
                rotation: '0',
                label: 'main',
              },
            });
            await app.close();
          },
        );

        it(
          'GET /settings/:plugin returns one plugin\'s settings',
          async () => {
            const harness = await buildContext();
            dataDir = harness.dataDir;
            const handle = harness.settings.forPlugin('screen').register(screenSchema);
            await handle.update({ rotation: '180' });
            const app = buildServer(harness.context);

            const response = await app.inject({
              method: 'GET',
              url: '/settings/screen',
            });
            expect(response.statusCode).toBe(200);
            expect(response.json()).toEqual({
              rotation: '180',
              label: 'main',
            });
            await app.close();
          },
        );

        it(
          'GET /settings/:plugin returns 404 for an unregistered plugin',
          async () => {
            const harness = await buildContext();
            dataDir = harness.dataDir;
            const app = buildServer(harness.context);

            const response = await app.inject({
              method: 'GET',
              url: '/settings/ghost',
            });
            expect(response.statusCode).toBe(404);
            await app.close();
          },
        );

        it(
          'GET /settings/schema returns JSON Schema keyed by plugin name',
          async () => {
            const harness = await buildContext();
            dataDir = harness.dataDir;
            harness.settings.forPlugin('screen').register(screenSchema);
            const app = buildServer(harness.context);

            const response = await app.inject({
              method: 'GET',
              url: '/settings/schema',
            });
            expect(response.statusCode).toBe(200);
            const body = response.json() as Record<
              string,
              { type: string;
                properties?: Record<string, unknown>; }
            >;
            expect(body.screen?.type).toBe('object');
            expect(Object.keys(body.screen?.properties ?? {})).toEqual([
              'label',
              'rotation',
            ]);
            await app.close();
          },
        );
      },
    );
  },
);
