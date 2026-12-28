import {
  access,
  mkdir,
  mkdtemp,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import type {
  AddressInfo,
  Server,
} from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Aedes } from 'aedes';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { cmd } from '@/core/command';
import type { Logger } from '@/core/logger';
import { readPluginStartFailures } from '@/core/plugin';
import type {
  PluginStartFailure,
  Plugin,
} from '@/core/plugin';
import { z } from '@/core/zod';
import { createApp } from '@/createApp';
import type {
  App,
  CreateAppOptions,
} from '@/createApp';
import { defaultPlugins } from '@/defaultPlugins';
import { createError } from '@/lib/errors';
import { plugin as addressesPlugin } from '@/plugins/addresses';
import { plugin as channelsPlugin } from '@/plugins/channels';
import { plugin as hostInfoPlugin } from '@/plugins/host-info';
import { plugin as layersPlugin } from '@/plugins/layers';
import { plugin as lockPlugin } from '@/plugins/lock';
import { plugin as rendererBridgePlugin } from '@/plugins/renderer-bridge';
import { plugin as restApiPlugin } from '@/plugins/rest-api';
import { counterPlugin } from '@/test-fixtures/counterPlugin';
import type { CounterState } from '@/test-fixtures/counterPlugin';
import { fakeLogger } from '@/test-fixtures/fakeLogger';
import {
  GATEWAY_START_BRIDGE_PORT,
  GATEWAY_START_DEV_HTTP_PORT,
  GATEWAY_START_REST_PORT,
} from '@/test-fixtures/ports';
import { trackIntervals } from '@/test-fixtures/trackIntervals';
import { startGateway } from './startGateway';
import type { GatewayStart } from './startGateway';

const withCommand = (
  name: string,
  rest: Partial<Plugin> = {},
): Plugin => ({
  name,
  onRegister: (context) => {
    context.commands.register({
      name: `${name}:noop`,
      schema: z.object({}),
      handler: () => undefined,
    });
  },
  ...rest,
});

const failsInOnStart = (name: string): Plugin => withCommand(
  name,
  {
    onStart: () => {
      throw new Error(`${name} exploded`);
    },
  },
);

const REST_URL = `http://127.0.0.1:${String(GATEWAY_START_REST_PORT)}/api/v1`;

const restConfig = {
  'rest-api': {
    host: '127.0.0.1',
    port: GATEWAY_START_REST_PORT,
  },
};

const bridgeConfig = {
  'renderer-bridge': {
    host: '127.0.0.1',
    port: GATEWAY_START_BRIDGE_PORT,
  },
};

async function listensOn(port: number): Promise<boolean> {
  const probe = createServer();
  return new Promise((resolve) => {
    probe.once(
      'error',
      () => resolve(true),
    );
    probe.listen(
      port,
      '127.0.0.1',
      () => probe.close(() => resolve(false)),
    );
  });
}

describe(
  'startGateway',
  () => {
    let dataDir: string;
    let logger: Logger;
    let built: App[];
    let builds: Partial<CreateAppOptions>[];
    let stderr: string[];

    const reportPath = (): string => join(
      dataDir,
      'plugin-start-failures.json',
    );

    const recorded = (): Promise<PluginStartFailure[]> => readPluginStartFailures(dataDir);

    const hasRecord = (): Promise<boolean> => access(reportPath()).then(
      () => true,
      () => false,
    );

    const errorLines = (): unknown[][] => vi.mocked(logger.error).mock.calls;

    const errorMessages = (): unknown[] => errorLines().map((line) => line[1]);

    const commandNames = (app: App): string[] => app.commands.getDefinitions().map((definition) => definition.name);

    const start = (
      plugins: Plugin[],
      optionalPlugins: string[],
      configRaw: Record<string, unknown> = {},
    ): Promise<GatewayStart> => startGateway({
      plugins,
      optionalPlugins,
      buildApp: async (overrides = {}) => {
        builds.push(overrides);
        const app = await createApp({
          plugins,
          configRaw: {
            'data-dir': dataDir,
            ...configRaw,
          },
          logger,
          ...overrides,
        });
        built.push(app);
        return app;
      },
    });

    beforeEach(async () => {
      dataDir = await mkdtemp(join(
        tmpdir(),
        'catode-gateway-start-',
      ));
      logger = fakeLogger();
      built = [];
      builds = [];
      stderr = [];
      vi.spyOn(
        process.stderr,
        'write',
      ).mockImplementation((chunk) => {
        stderr.push(String(chunk));
        return true;
      });
    });

    afterEach(async () => {
      vi.restoreAllMocks();
      for (const app of built) {
        await app.stop('test');
      }
      await rm(
        dataDir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'starts without an optional plugin whose onStart throws, and reports it',
      async () => {
        const {
          app,
          isStarted,
        } = await start(
          [
            counterPlugin,
            failsInOnStart('boom'),
          ],
          ['boom'],
        );
        const startFailures = await recorded();

        expect(isStarted).toBe(true);
        expect(startFailures).toEqual([
          {
            plugin: 'boom',
            phase: 'onStart',
            message: 'boom exploded',
            time: expect.any(String) as unknown,
          },
        ]);
        expect(commandNames(app)).not.toContain('boom:noop');
        await app.commands.execute(cmd(
          'counter:increment',
          {},
        ));
        expect(app.store.slice<CounterState>('counter').get().count).toBe(1);

        expect(stderr).toEqual(['catode: plugin boom was left out (onStart): boom exploded\n']);
        expect(errorLines()).toEqual([
          [
            {
              error: expect.objectContaining({
                name: 'PluginStartFailedError',
                message: '[plugin:boom] boom exploded',
              }) as unknown,
            },
            'start failed; running cleanups',
          ],
          [
            {
              plugin: 'boom',
              phase: 'onStart',
              reason: 'boom exploded',
            },
            'plugin left out; the gateway starts without it',
          ],
        ]);
      },
    );

    it(
      'builds the second app with the first one\'s logger and without the plugin',
      async () => {
        const boom = failsInOnStart('boom');
        await start(
          [
            counterPlugin,
            boom,
          ],
          ['boom'],
        );

        expect(builds).toHaveLength(2);
        expect(builds[1]).toEqual({
          plugins: [counterPlugin],
          logger: built[0]?.logger,
        });
      },
    );

    it(
      'starts without an optional plugin whose onRegister throws',
      async () => {
        const {
          app,
          isStarted,
        } = await start(
          [
            counterPlugin,
            {
              name: 'boom',
              onRegister: (context) => {
                context.commands.register({
                  name: 'boom:noop',
                  schema: z.object({}),
                  handler: () => undefined,
                });
                throw new Error('register exploded');
              },
            },
          ],
          ['boom'],
        );
        const startFailures = await recorded();

        expect(isStarted).toBe(true);
        expect(startFailures).toMatchObject([
          {
            plugin: 'boom',
            phase: 'onRegister',
            message: 'register exploded',
          },
        ]);
        expect(commandNames(app)).not.toContain('boom:noop');
        expect(commandNames(app)).toContain('counter:increment');
      },
    );

    it(
      'starts without an optional plugin that depends on a plugin nobody registered',
      async () => {
        const { isStarted } = await start(
          [
            counterPlugin,
            withCommand(
              'needs-gone',
              { dependencies: ['gone'] },
            ),
          ],
          ['needs-gone'],
        );
        const startFailures = await recorded();

        expect(isStarted).toBe(true);
        expect(startFailures).toMatchObject([
          {
            plugin: 'needs-gone',
            phase: 'dependency',
            message: 'Plugin \'needs-gone\' depends on \'gone\', which is not registered',
          },
        ]);
      },
    );

    it(
      'leaves out, in the same round, the optional plugins that depend on the one that failed',
      async () => {
        const {
          app,
          isStarted,
        } = await start(
          [
            counterPlugin,
            failsInOnStart('boom'),
            withCommand(
              'needs-boom',
              { dependencies: ['boom'] },
            ),
            withCommand(
              'needs-needs-boom',
              { dependencies: ['needs-boom'] },
            ),
            withCommand('fine'),
          ],
          [
            'boom',
            'needs-boom',
            'needs-needs-boom',
            'fine',
          ],
        );
        const startFailures = await recorded();

        expect(isStarted).toBe(true);
        expect(builds).toHaveLength(2);
        expect(startFailures).toMatchObject([
          {
            plugin: 'boom',
            phase: 'onStart',
            message: 'boom exploded',
          },
          {
            plugin: 'needs-boom',
            phase: 'dependency',
            message: 'needs \'boom\', which was left out',
          },
          {
            plugin: 'needs-needs-boom',
            phase: 'dependency',
            message: 'needs \'needs-boom\', which was left out',
          },
        ]);
        expect(commandNames(app)).toContain('fine:noop');
        expect(commandNames(app)).not.toContain('needs-boom:noop');
        expect(stderr).toHaveLength(3);
        expect(errorMessages()).toEqual([
          'start failed; running cleanups',
          'plugin left out; the gateway starts without it',
          'plugin left out; the gateway starts without it',
          'plugin left out; the gateway starts without it',
        ]);
      },
    );

    it(
      'takes one round per failing plugin',
      async () => {
        const {
          app,
          isStarted,
        } = await start(
          [
            counterPlugin,
            failsInOnStart('boom-a'),
            failsInOnStart('boom-b'),
          ],
          [
            'boom-a',
            'boom-b',
          ],
        );
        const startFailures = await recorded();

        expect(isStarted).toBe(true);
        expect(builds).toHaveLength(3);
        expect(startFailures.map((entry) => entry.plugin)).toEqual([
          'boom-a',
          'boom-b',
        ]);
        expect(errorMessages()).toEqual([
          'start failed; running cleanups',
          'plugin left out; the gateway starts without it',
          'start failed; running cleanups',
          'plugin left out; the gateway starts without it',
        ]);
        expect(commandNames(app)).toContain('counter:increment');
      },
    );

    it(
      'leaves out every optional plugin of a dependency cycle',
      async () => {
        const { isStarted } = await start(
          [
            counterPlugin,
            {
              name: 'a',
              dependencies: ['b'],
            },
            {
              name: 'b',
              dependencies: ['a'],
            },
          ],
          [
            'a',
            'b',
          ],
        );
        const startFailures = await recorded();

        expect(isStarted).toBe(true);
        expect(builds).toHaveLength(2);
        expect(startFailures).toMatchObject([
          {
            plugin: 'a',
            phase: 'dependency',
            message: 'Cyclic plugin dependency: a → b → a',
          },
          {
            plugin: 'b',
            phase: 'dependency',
            message: 'needs \'a\', which was left out',
          },
        ]);
      },
    );

    it(
      'starts without an optional plugin whose config is not valid',
      async () => {
        const { isStarted } = await start(
          [
            counterPlugin,
            {
              name: 'strict',
              configSchema: z.object({ size: z.number() }),
            },
          ],
          ['strict'],
          { strict: { size: 'large' } },
        );
        const startFailures = await recorded();

        expect(isStarted).toBe(true);
        expect(startFailures).toMatchObject([
          {
            plugin: 'strict',
            phase: 'config',
          },
        ]);
        expect(startFailures[0]?.message).toMatch(/^Invalid config for 'strict'/u);
      },
    );

    it(
      'starts without an optional plugin whose routes rest-api cannot serve, and leaves no timer of the first round behind',
      async () => {
        const {
          started,
          cleared,
        } = trackIntervals(() => built.length === 1);

        const { isStarted } = await start(
          [
            counterPlugin,
            hostInfoPlugin,
            addressesPlugin,
            restApiPlugin,
            {
              name: 'bad-routes',
              httpRoutes: () => {
                throw new Error('routes exploded');
              },
            },
          ],
          ['bad-routes'],
          restConfig,
        );
        const startFailures = await recorded();

        expect(isStarted).toBe(true);
        expect(startFailures).toMatchObject([
          {
            plugin: 'bad-routes',
            phase: 'onStart',
            message: 'Routes of plugin \'bad-routes\' cannot be served: routes exploded',
          },
        ]);
        expect(started.length).toBeGreaterThan(0);
        expect(started.filter((timer) => !cleared.includes(timer))).toEqual([]);
        expect(errorMessages()).toEqual([
          'start failed; running cleanups',
          'plugin left out; the gateway starts without it',
        ]);
        expect((await fetch(REST_URL)).status).toBe(200);
      },
    );

    it.each([
      {
        fault: 'a resource over a slice nobody registered',
        plugin: {
          name: 'bad-resource',
          resources: [
            {
              name: 'things',
              slice: 'gone',
              key: 'name',
            },
          ],
        } satisfies Plugin,
        message: 'Resource \'things\' of plugin \'bad-resource\' declares slice \'gone\', which is not registered',
      },
      {
        fault: 'a resource with a command nobody registered',
        plugin: {
          name: 'bad-resource',
          resources: [
            {
              name: 'things',
              slice: 'counter',
              key: 'name',
              commands: { create: 'things:create' },
            },
          ],
        } satisfies Plugin,
        message: 'Resource \'things\' of plugin \'bad-resource\' declares create command \'things:create\', which is not registered',
      },
    ])(
      'starts without an optional plugin that declares $fault',
      async ({
        plugin,
        message,
      }) => {
        const { isStarted } = await start(
          [
            counterPlugin,
            hostInfoPlugin,
            addressesPlugin,
            restApiPlugin,
            plugin,
          ],
          [plugin.name],
          restConfig,
        );
        const startFailures = await recorded();

        expect(isStarted).toBe(true);
        expect(startFailures).toMatchObject([
          {
            plugin: plugin.name,
            phase: 'onStart',
            message,
          },
        ]);
        expect((await fetch(`${REST_URL}/things`)).status).toBe(404);
      },
    );

    it.each([
      {
        fault: 'declares a renderer slice nobody registered',
        plugin: {
          name: 'bad-slice',
          rendererSlices: ['gone' as never],
        } satisfies Plugin,
        message: 'Plugin \'bad-slice\' declares renderer slice \'gone\', which is not registered',
      },
      {
        fault: 'mounts content that cannot be served',
        plugin: {
          name: 'bad-content',
          onRegister: (context) => {
            context.content.mount(() => {
              throw new Error('content exploded');
            });
          },
        } satisfies Plugin,
        message: 'Content of plugin \'bad-content\' cannot be served: content exploded',
      },
    ])(
      'starts without an optional plugin that $fault',
      async ({
        plugin,
        message,
      }) => {
        const { isStarted } = await start(
          [
            counterPlugin,
            hostInfoPlugin,
            addressesPlugin,
            rendererBridgePlugin,
            plugin,
          ],
          [plugin.name],
          bridgeConfig,
        );
        const startFailures = await recorded();

        expect(isStarted).toBe(true);
        expect(startFailures).toMatchObject([
          {
            plugin: plugin.name,
            phase: 'onStart',
            message,
          },
        ]);
        expect(await listensOn(GATEWAY_START_BRIDGE_PORT)).toBe(true);
        expect(errorMessages()).toEqual([
          'start failed; running cleanups',
          'plugin left out; the gateway starts without it',
        ]);
      },
    );

    it(
      'closes the first bridge server, with the content mounted before the content that cannot be served',
      async () => {
        const closed = vi.fn();

        const { isStarted } = await start(
          [
            hostInfoPlugin,
            addressesPlugin,
            rendererBridgePlugin,
            {
              name: 'mounted',
              onRegister: (context) => {
                context.content.mount((app) => {
                  app.addHook(
                    'onClose',
                    () => {
                      closed();
                    },
                  );
                });
              },
            },
            {
              name: 'bad-content',
              onRegister: (context) => {
                context.content.mount(() => {
                  throw new Error('content exploded');
                });
              },
            },
          ],
          ['bad-content'],
          bridgeConfig,
        );

        expect(isStarted).toBe(true);
        expect(closed).toHaveBeenCalledOnce();
      },
    );

    it(
      'starts without an optional plugin whose query reads the slice of a plugin that was left out',
      async () => {
        const { isStarted } = await start(
          [
            {
              name: 'boom',
              onRegister: (context) => {
                context.store.register({
                  name: 'boom',
                  initialState: {},
                  persistent: false,
                  reducer: (state) => state,
                });
              },
              onStart: () => {
                throw new Error('boom exploded');
              },
            },
            {
              name: 'reads-boom',
              onRegister: (context) => {
                context.queries.register({
                  name: 'reads-boom:get',
                  slices: ['boom'],
                  schema: z.object({}),
                  select: ({ boom }: { boom: unknown }) => boom,
                });
              },
            },
          ],
          [
            'boom',
            'reads-boom',
          ],
        );
        const startFailures = await recorded();

        expect(isStarted).toBe(true);
        expect(builds).toHaveLength(3);
        expect(startFailures).toMatchObject([
          {
            plugin: 'boom',
            phase: 'onStart',
          },
          {
            plugin: 'reads-boom',
            phase: 'onRegister',
            message: 'Query \'reads-boom:get\' reads \'boom\', which no plugin registered as a slice',
          },
        ]);
      },
    );

    it(
      'gives up when a plugin that is not optional throws, and writes no record',
      async () => {
        const { isStarted } = await start(
          [
            counterPlugin,
            failsInOnStart('bundled'),
            withCommand('fine'),
          ],
          ['fine'],
        );

        expect(isStarted).toBe(false);
        expect(builds).toHaveLength(1);
        expect(await hasRecord()).toBe(false);
        expect(stderr).toEqual([]);
        expect(errorLines()).toEqual([
          [
            {
              error: expect.objectContaining({
                name: 'PluginStartFailedError',
                message: '[plugin:bundled] bundled exploded',
              }) as unknown,
            },
            'start failed; running cleanups',
          ],
        ]);
      },
    );

    it(
      'gives up when a plugin that is not optional throws after an optional one was left out, also when the error names that one, and keeps the record',
      async () => {
        const plugins = [
          counterPlugin,
          failsInOnStart('boom'),
        ];
        let rounds = 0;
        const bundled: Plugin = {
          name: 'bundled',
          onStart: () => {
            rounds += 1;
            if (rounds === 2) {
              throw createError({
                name: 'BundledFailedError',
                message: 'bundled exploded',
                metadata: { plugin: 'boom' },
              });
            }
          },
        };

        const { isStarted } = await start(
          [
            bundled,
            ...plugins,
          ],
          ['boom'],
        );
        const startFailures = await recorded();

        expect(isStarted).toBe(false);
        expect(builds).toHaveLength(2);
        expect(startFailures.map((entry) => entry.plugin)).toEqual(['boom']);
      },
    );

    it(
      'removes the record of an earlier start when nothing is left out',
      async () => {
        await writeFile(
          reportPath(),
          JSON.stringify([
            {
              plugin: 'boom',
              phase: 'onStart',
              message: 'boom exploded',
              time: '2026-12-26T00:00:00.000Z',
            },
          ]),
        );

        const { isStarted } = await start(
          [counterPlugin],
          [],
        );

        expect(isStarted).toBe(true);
        expect(await hasRecord()).toBe(false);
        expect(errorLines()).toEqual([]);
      },
    );

    it(
      'fires a missed catch-up timer once, and its effect on stored state is there after the second start',
      async () => {
        const stateDir = join(
          dataDir,
          'state',
        );
        await mkdir(stateDir);
        await writeFile(
          join(
            stateDir,
            'lock.json',
          ),
          JSON.stringify({ locked: true }),
        );
        await writeFile(
          join(
            stateDir,
            'scheduler.json',
          ),
          JSON.stringify({
            'lock:auto-unlock': {
              command: { unlock: {} },
              fireAt: Date.now() - 1000,
              persistence: 'catchup',
            },
          }),
        );
        const unlocked = vi.fn();

        const {
          app,
          isStarted,
        } = await start(
          [
            channelsPlugin,
            layersPlugin,
            lockPlugin,
            {
              name: 'counts-unlocks',
              onRegister: (context) => {
                context.bus.on(
                  'lock:unlocked',
                  unlocked,
                );
              },
            },
            failsInOnStart('boom'),
          ],
          ['boom'],
        );

        expect(isStarted).toBe(true);
        expect(builds).toHaveLength(2);
        expect(unlocked).toHaveBeenCalledOnce();
        expect(app.store.slice<{ locked: boolean }>('lock').get().locked).toBe(false);
        expect(app.store.slice('scheduler').get()).toEqual({});
      },
    );

    describe(
      'with every bundled plugin, started twice in one process',
      () => {
        let broker: Aedes;
        let brokerServer: Server;

        beforeEach(async () => {
          broker = await Aedes.createBroker();
          brokerServer = createServer((socket) => {
            broker.handle(socket);
          });
          await new Promise<void>((listening) => {
            brokerServer.listen(
              0,
              '127.0.0.1',
              listening,
            );
          });
        });

        afterEach(async () => {
          for (const app of built) {
            await app.stop('test');
          }
          await new Promise((closed) => {
            brokerServer.close(closed);
          });
          await new Promise<void>((closed) => {
            broker.close(closed);
          });
        });

        it(
          'listens on the same ports again, reconnects its clients, and leaves no interval of the first round behind',
          async () => {
            const {
              started: firstRound,
              cleared,
            } = trackIntervals(() => built.length === 1);
            const bundledStarts = vi.fn();

            const {
              app,
              isStarted,
            } = await start(
              [
                ...defaultPlugins,
                {
                  name: 'last-bundled',
                  onStart: bundledStarts,
                },
                failsInOnStart('boom'),
              ],
              ['boom'],
              {
                ...restConfig,
                ...bridgeConfig,
                'dev-http': {
                  host: '127.0.0.1',
                  port: GATEWAY_START_DEV_HTTP_PORT,
                },
                'mock-renderer': {
                  enabled: true,
                  url: `ws://127.0.0.1:${String(GATEWAY_START_BRIDGE_PORT)}/`,
                },
                mqtt: {
                  enabled: true,
                  broker: `mqtt://127.0.0.1:${String((brokerServer.address() as AddressInfo).port)}`,
                },
              },
            );
            const startFailures = await recorded();

            expect(isStarted).toBe(true);
            expect(startFailures.map((entry) => entry.plugin)).toEqual(['boom']);
            expect(bundledStarts).toHaveBeenCalledTimes(2);
            expect(errorLines()).toHaveLength(2);

            expect(firstRound.length).toBeGreaterThan(0);
            expect(firstRound.filter((timer) => !cleared.includes(timer))).toEqual([]);

            expect((await fetch(REST_URL)).status).toBe(200);
            expect((await fetch(`http://127.0.0.1:${String(GATEWAY_START_DEV_HTTP_PORT)}/state`)).status).toBe(200);
            await vi.waitFor(() => {
              expect(app.store.slice<{ connected: boolean }>('mock-renderer').get().connected).toBe(true);
              expect(app.store.slice<{ connected: boolean }>('mqtt').get().connected).toBe(true);
            });
            expect(broker.connectedClients).toBe(1);

            expect(await app.stop('test')).toBe(0);
            for (const port of [
              GATEWAY_START_REST_PORT,
              GATEWAY_START_DEV_HTTP_PORT,
              GATEWAY_START_BRIDGE_PORT,
            ]) {
              expect(await listensOn(port)).toBe(false);
            }
          },
          20_000,
        );
      },
    );
  },
);
