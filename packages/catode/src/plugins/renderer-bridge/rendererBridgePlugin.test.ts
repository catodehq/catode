import { rm } from 'node:fs/promises';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import WebSocket from 'ws';
import { cmd } from '@/core/command';
import { PluginManager } from '@/core/plugin';
import type { Plugin } from '@/core/plugin';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';
import { plugin as addressesPlugin } from '@/plugins/addresses';
import { plugin as certsPlugin } from '@/plugins/certs';
import { plugin as channelsPlugin } from '@/plugins/channels';
import { plugin as hostInfoPlugin } from '@/plugins/host-info';
import { plugin as layersPlugin } from '@/plugins/layers';
import { plugin as layoutsPlugin } from '@/plugins/layouts';
import { plugin as lockPlugin } from '@/plugins/lock';
import { plugin as managedChannelsPlugin } from '@/plugins/managed-channels';
import { plugin as notificationsPlugin } from '@/plugins/notifications';
import { plugin as outputsPlugin } from '@/plugins/outputs';
import { RENDERER_BRIDGE_TEST_PORT } from '@/test-fixtures/ports';
import type { WSMessage } from '@/wire';
import { rendererBridgePlugin } from './rendererBridgePlugin';
import {
  buildStateSync,
  collectRendererSlices,
  setupBridgeListeners,
  setupHeartbeat,
} from './runtime';
import type { HeartbeatSocket } from './runtime';

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface RendererStateMap {
    gadgets: { count: number };
    nope: unknown;
  }
}

const TEST_URL = `ws://127.0.0.1:${String(RENDERER_BRIDGE_TEST_PORT)}/`;

const openClient = (): Promise<{
  client: WebSocket;
  messages: WSMessage[];
  closed: boolean;
}> => {
  return new Promise((
    resolve,
    reject,
  ) => {
    const client = new WebSocket(TEST_URL);
    const tracker = {
      client,
      messages: [] as WSMessage[],
      closed: false,
    };
    client.on(
      'message',
      (data: WebSocket.RawData) => {
        tracker.messages.push(JSON.parse(data.toString()) as WSMessage);
      },
    );
    client.on(
      'close',
      () => {
        tracker.closed = true;
      },
    );
    client.on(
      'open',
      () => {
        resolve(tracker);
      },
    );
    client.on(
      'error',
      reject,
    );
  });
};

const waitFor = async <T>(
  fn: () => T | undefined,
  {
    timeoutMs = 2000,
    intervalMs = 10,
  }: { timeoutMs?: number;
    intervalMs?: number; } = {},
): Promise<T> => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = fn();
    if (value !== undefined) {
      return value;
    }
    if (Date.now() > deadline) {
      throw new Error('waitFor timed out');
    }
    await new Promise((resolve) => setTimeout(
      resolve,
      intervalMs,
    ));
  }
};

type FakeSocket = HeartbeatSocket & {
  pings: number;
  terminations: number;
  pongListeners: Array<() => void>;
  emitPong: () => void;
};

const fakeSocket = (): FakeSocket => {
  const pongListeners: Array<() => void> = [];
  const socket: FakeSocket = {
    pings: 0,
    terminations: 0,
    pongListeners,
    ping: () => {
      socket.pings += 1;
    },
    terminate: () => {
      socket.terminations += 1;
    },
    on: (
      _event,
      listener,
    ) => {
      pongListeners.push(listener);
    },
    emitPong: () => {
      for (const listener of pongListeners) {
        listener();
      }
    },
  };
  return socket;
};

const RENDERER_FACING_PLUGINS = [
  channelsPlugin,
  managedChannelsPlugin,
  outputsPlugin,
  layoutsPlugin,
  layersPlugin,
  lockPlugin,
  notificationsPlugin,
  certsPlugin,
];

const setupHarness = async (): Promise<{
  harness: Awaited<ReturnType<typeof createTestHarness>>;
  manager: PluginManager;
}> => {
  const harness = await createTestHarness({
    prefix: 'catode-bridge-',
    plugins: RENDERER_FACING_PLUGINS,
  });
  const manager = new PluginManager(harness.managerContext);
  for (const plugin of RENDERER_FACING_PLUGINS) {
    manager.register(plugin);
  }
  await manager.startAll();
  await harness.commands.execute({
    'managed-channels:create': {
      name: 'news',
      url: 'https://example.com/news',
    },
  });
  return {
    harness,
    manager,
  };
};

describe(
  'RendererBridgePlugin',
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

    describe(
      'buildStateSync',
      () => {
        it(
          'captures the current channels, outputs, and layouts slices',
          async () => {
            const { harness } = await setupHarness();
            dataDir = harness.dataDir;
            const context = harness.pluginContextFor('renderer-bridge');
            await harness.commands.execute({
              'outputs:display': {
                output: 'main',
                channel: 'news',
              },
            });
            await harness.commands.execute({
              'layouts:create': {
                name: 'banner',
                areas: {
                  header: {
                    x: 0,
                    y: 0,
                    width: 100,
                    height: 10,
                  },
                },
              },
            });

            await harness.commands.execute({
              'notifications:show': {
                id: 'hello',
                title: 'Hi',
              },
            });

            const message = buildStateSync(
              context,
              collectRendererSlices(context),
            ) as WSMessage;
            expect(message.type).toBe('state_sync');
            if (message.type !== 'state_sync') {
              throw new Error('unreachable');
            }
            expect(message.payload.channels.news?.url).toBe('https://example.com/news');
            expect(message.payload.outputs.main?.channel).toBe('news');
            expect(message.payload.layouts.banner?.areas.header?.width).toBe(100);
            expect(message.payload.notifications.hello?.title).toBe('Hi');
          },
        );
      },
    );

    describe(
      'collectRendererSlices',
      () => {
        it(
          'returns only the slices plugins declare, in plugin order',
          async () => {
            const { harness } = await setupHarness();
            dataDir = harness.dataDir;
            const context = harness.pluginContextFor('renderer-bridge');

            expect(collectRendererSlices(context)).toEqual([
              'channels',
              'outputs',
              'layouts',
              'layers',
              'lock',
              'notifications',
              'certs',
            ]);
            expect(Object.keys(buildStateSync(
              context,
              collectRendererSlices(context),
            ).payload)).not.toContain('scheduler');
          },
        );

        it(
          'includes a slice declared by a plugin the bridge has never heard of',
          async () => {
            const gadgetsPlugin: Plugin = {
              name: 'gadgets',
              rendererSlices: ['gadgets'],
              onRegister: (context) => {
                context.store.register({
                  name: 'gadgets',
                  initialState: { count: 3 },
                  reducer: (state) => state,
                });
              },
            };
            const harness = await createTestHarness({
              prefix: 'catode-bridge-',
              plugins: [gadgetsPlugin],
            });
            dataDir = harness.dataDir;
            const manager = new PluginManager(harness.managerContext);
            manager.register(gadgetsPlugin);
            await manager.startAll();
            const context = harness.pluginContextFor('renderer-bridge');

            expect(buildStateSync(
              context,
              collectRendererSlices(context),
            )).toEqual({
              type: 'state_sync',
              payload: { gadgets: { count: 3 } },
            });
          },
        );

        it(
          'throws when a plugin declares a slice that is not registered',
          async () => {
            const harness = await createTestHarness({
              prefix: 'catode-bridge-',
              plugins: [
                {
                  name: 'liar',
                  rendererSlices: ['nope'],
                },
              ],
            });
            dataDir = harness.dataDir;
            const context = harness.pluginContextFor('renderer-bridge');

            expect(() => collectRendererSlices(context)).toThrow(expect.objectContaining({
              name: 'RendererSliceMissingError',
              component: 'plugin:renderer-bridge',
            }));
          },
        );
      },
    );

    describe(
      'setupBridgeListeners',
      () => {
        it(
          'pushes state_sync when the channels slice changes',
          async () => {
            const { harness } = await setupHarness();
            dataDir = harness.dataDir;
            const context = harness.pluginContextFor('renderer-bridge');
            const sent: WSMessage[] = [];
            const cleanup = setupBridgeListeners(
              context,
              collectRendererSlices(context),
              (message) => {
                sent.push(message as WSMessage);
              },
            );

            await harness.commands.execute({
              'managed-channels:create': {
                name: 'cooking',
                url: 'https://example.com/cooking',
              },
            });

            expect(sent).toHaveLength(1);
            expect(sent[0]?.type).toBe('state_sync');
            const message = sent[0]!;
            if (message.type !== 'state_sync') {
              throw new Error('unreachable');
            }
            expect(Object.keys(message.payload.channels).sort()).toEqual([
              'cooking',
              'news',
            ]);

            cleanup();
          },
        );

        it(
          'pushes state_sync when the outputs slice changes (display)',
          async () => {
            const { harness } = await setupHarness();
            dataDir = harness.dataDir;
            const context = harness.pluginContextFor('renderer-bridge');
            const sent: WSMessage[] = [];
            const cleanup = setupBridgeListeners(
              context,
              collectRendererSlices(context),
              (message) => {
                sent.push(message as WSMessage);
              },
            );

            await harness.commands.execute({
              'outputs:display': {
                output: 'main',
                channel: 'news',
              },
            });

            const outputSyncs = sent.filter((message) => message.type === 'state_sync');
            expect(outputSyncs).toHaveLength(1);
            const last = outputSyncs[outputSyncs.length - 1]!;
            if (last.type !== 'state_sync') {
              throw new Error('unreachable');
            }
            expect(last.payload.outputs.main?.channel).toBe('news');

            cleanup();
          },
        );

        it(
          'pushes state_sync when the layouts slice changes',
          async () => {
            const { harness } = await setupHarness();
            dataDir = harness.dataDir;
            const context = harness.pluginContextFor('renderer-bridge');
            const sent: WSMessage[] = [];
            const cleanup = setupBridgeListeners(
              context,
              collectRendererSlices(context),
              (message) => {
                sent.push(message as WSMessage);
              },
            );

            await harness.commands.execute({
              'layouts:create': {
                name: 'badge',
                areas: {
                  corner: {
                    x: 80,
                    y: 80,
                    width: 15,
                    height: 15,
                  },
                },
              },
            });

            expect(sent).toHaveLength(1);
            const message = sent[0]!;
            if (message.type !== 'state_sync') {
              throw new Error('unreachable');
            }
            expect(message.payload.layouts.badge?.areas.corner?.width).toBe(15);

            cleanup();
          },
        );

        it(
          'pushes state_sync for a first notification and again for the layers it is shown in',
          async () => {
            const { harness } = await setupHarness();
            dataDir = harness.dataDir;
            const context = harness.pluginContextFor('renderer-bridge');
            const sent: WSMessage[] = [];
            const cleanup = setupBridgeListeners(
              context,
              collectRendererSlices(context),
              (message) => {
                sent.push(message as WSMessage);
              },
            );

            await harness.commands.execute({
              'notifications:show': {
                id: 'toast',
                body: 'hello',
              },
            });

            expect(sent).toHaveLength(2);
            const message = sent[1]!;
            if (message.type !== 'state_sync') {
              throw new Error('unreachable');
            }
            expect(message.payload.notifications.toast?.body).toBe('hello');
            expect(Object.keys(message.payload.layers)).toEqual([
              'notifications:toasts',
              'notifications:emergency',
            ]);

            cleanup();
          },
        );

        it(
          'emits a refresh message on outputs:refreshed (no state_sync, since state did not change)',
          async () => {
            const { harness } = await setupHarness();
            dataDir = harness.dataDir;
            const context = harness.pluginContextFor('renderer-bridge');
            await harness.commands.execute({
              'outputs:display': {
                output: 'main',
                channel: 'news',
              },
            });

            const sent: WSMessage[] = [];
            const cleanup = setupBridgeListeners(
              context,
              collectRendererSlices(context),
              (message) => {
                sent.push(message as WSMessage);
              },
            );

            await harness.commands.execute({
              'outputs:refresh': { output: 'main' },
            });

            expect(sent).toEqual([
              {
                type: 'refresh',
                payload: { output: 'main' },
              },
            ]);

            cleanup();
          },
        );

        it(
          'sends a restart message for every renderer, or for the one that is named',
          async () => {
            const { harness } = await setupHarness();
            dataDir = harness.dataDir;
            const context = harness.pluginContextFor('renderer-bridge');
            const sent: WSMessage[] = [];
            const cleanup = setupBridgeListeners(
              context,
              collectRendererSlices(context),
              (message) => {
                sent.push(message as WSMessage);
              },
            );

            harness.bus.emit(
              'renderer-bridge:restart-requested',
              {},
            );
            harness.bus.emit(
              'renderer-bridge:restart-requested',
              { renderer: 'kitchen' },
            );
            cleanup();
            harness.bus.emit(
              'renderer-bridge:restart-requested',
              {},
            );

            expect(sent).toEqual([
              {
                type: 'restart',
                payload: {},
              },
              {
                type: 'restart',
                payload: { renderer: 'kitchen' },
              },
            ]);
          },
        );

        it(
          'sends an identify message with the renderer it is for and how long the splash stays',
          async () => {
            const { harness } = await setupHarness();
            dataDir = harness.dataDir;
            const context = harness.pluginContextFor('renderer-bridge');
            const sent: WSMessage[] = [];
            const cleanup = setupBridgeListeners(
              context,
              collectRendererSlices(context),
              (message) => {
                sent.push(message as WSMessage);
              },
            );

            harness.bus.emit(
              'renderer-bridge:identify-requested',
              {
                renderer: 'kitchen',
                durationMs: 5000,
              },
            );
            cleanup();
            harness.bus.emit(
              'renderer-bridge:identify-requested',
              { durationMs: 5000 },
            );

            expect(sent).toEqual([
              {
                type: 'identify',
                payload: {
                  renderer: 'kitchen',
                  durationMs: 5000,
                },
              },
            ]);
          },
        );

        it(
          'cleanup stops further pushes',
          async () => {
            const { harness } = await setupHarness();
            dataDir = harness.dataDir;
            const context = harness.pluginContextFor('renderer-bridge');
            const sent: WSMessage[] = [];
            const cleanup = setupBridgeListeners(
              context,
              collectRendererSlices(context),
              (message) => {
                sent.push(message as WSMessage);
              },
            );

            cleanup();

            await harness.commands.execute({
              'outputs:display': {
                output: 'main',
                channel: 'news',
              },
            });
            await harness.commands.execute({
              'outputs:refresh': { output: 'main' },
            });

            expect(sent).toEqual([]);
          },
        );
      },
    );

    describe(
      'setupHeartbeat',
      () => {
        beforeEach(() => {
          vi.useFakeTimers();
        });

        afterEach(() => {
          vi.useRealTimers();
        });

        it(
          'pings on every interval tick',
          () => {
            const socket = fakeSocket();
            const stop = setupHeartbeat(
              socket,
              1000,
            );

            vi.advanceTimersByTime(1000);
            expect(socket.pings).toBe(1);

            socket.emitPong();
            vi.advanceTimersByTime(1000);
            expect(socket.pings).toBe(2);
            expect(socket.terminations).toBe(0);

            stop();
          },
        );

        it(
          'terminates the socket if no pong arrives between pings',
          () => {
            const socket = fakeSocket();
            const stop = setupHeartbeat(
              socket,
              1000,
            );

            vi.advanceTimersByTime(1000);
            expect(socket.pings).toBe(1);
            expect(socket.terminations).toBe(0);

            vi.advanceTimersByTime(1000);
            expect(socket.terminations).toBe(1);

            stop();
          },
        );

        it(
          'keeps the socket alive as long as pongs keep arriving',
          () => {
            const socket = fakeSocket();
            const stop = setupHeartbeat(
              socket,
              1000,
            );

            for (let tick = 0; tick < 5; tick += 1) {
              vi.advanceTimersByTime(1000);
              socket.emitPong();
            }
            expect(socket.pings).toBe(5);
            expect(socket.terminations).toBe(0);

            stop();
          },
        );

        it(
          'stop() prevents further pings',
          () => {
            const socket = fakeSocket();
            const stop = setupHeartbeat(
              socket,
              1000,
            );

            stop();
            vi.advanceTimersByTime(10_000);
            expect(socket.pings).toBe(0);
            expect(socket.terminations).toBe(0);
          },
        );
      },
    );

    describe(
      'multi-client broadcast',
      () => {
        let harness: Awaited<ReturnType<typeof createTestHarness>>;
        let manager: PluginManager;

        beforeEach(async () => {
          harness = await createTestHarness({
            prefix: 'catode-bridge-multi-',
            configRaw: {
              'renderer-bridge': {
                host: '127.0.0.1',
                port: RENDERER_BRIDGE_TEST_PORT,
              },
            },
          });
          manager = new PluginManager(harness.managerContext);
          manager.register(channelsPlugin);
          manager.register(managedChannelsPlugin);
          manager.register(outputsPlugin);
          manager.register(layoutsPlugin);
          manager.register(layersPlugin);
          manager.register(lockPlugin);
          manager.register(notificationsPlugin);
          manager.register(certsPlugin);
          manager.register(hostInfoPlugin);
          manager.register(addressesPlugin);
          manager.register(rendererBridgePlugin);
          harness.config.finalize(harness.logger);
          await manager.setupAll();
          await manager.startAll();
        });

        afterEach(async () => {
          await manager.stopAll();
          await rm(
            harness.dataDir,
            {
              recursive: true,
              force: true,
            },
          );
        });

        it(
          'a second connection does not close the first',
          async () => {
            const a = await openClient();
            await waitFor(() => (a.messages.length >= 1 ? true : undefined));
            const b = await openClient();
            await waitFor(() => (b.messages.length >= 1 ? true : undefined));

            // Briefly settle to surface any close that the bridge would have sent.
            await new Promise((resolve) => setTimeout(
              resolve,
              50,
            ));
            expect(a.closed).toBe(false);
            expect(b.closed).toBe(false);

            a.client.close();
            b.client.close();
          },
        );

        it(
          'broadcasts state_sync to every connected client',
          async () => {
            const a = await openClient();
            const b = await openClient();
            await waitFor(() => (a.messages.length >= 1 && b.messages.length >= 1 ? true : undefined));
            const aBefore = a.messages.length;
            const bBefore = b.messages.length;

            await harness.commands.execute({
              'managed-channels:create': {
                name: 'news',
                url: 'https://example.com/news',
              },
            });

            await waitFor(() =>
              a.messages.length > aBefore && b.messages.length > bBefore ? true : undefined);

            const lastA = a.messages[a.messages.length - 1]!;
            const lastB = b.messages[b.messages.length - 1]!;
            if (lastA.type !== 'state_sync' || lastB.type !== 'state_sync') {
              throw new Error('expected state_sync on both clients');
            }
            expect(lastA.payload.channels.news?.url).toBe('https://example.com/news');
            expect(lastB.payload.channels.news?.url).toBe('https://example.com/news');

            a.client.close();
            b.client.close();
          },
        );

        it(
          'removes a client from the broadcast set on close',
          async () => {
            const a = await openClient();
            const b = await openClient();
            await waitFor(() => (a.messages.length >= 1 && b.messages.length >= 1 ? true : undefined));

            a.client.close();
            await waitFor(() => (a.closed ? true : undefined));
            const bBefore = b.messages.length;

            await harness.commands.execute({
              'managed-channels:create': {
                name: 'news',
                url: 'https://example.com/news',
              },
            });
            await waitFor(() => (b.messages.length > bBefore ? true : undefined));

            // a stayed closed; b kept getting updates.
            expect(a.closed).toBe(true);
            expect(b.messages.length).toBeGreaterThan(bBefore);

            b.client.close();
          },
        );
      },
    );
  },
);

describe(
  'renderer-bridge:restart-renderers',
  () => {
    let harness: Awaited<ReturnType<typeof createTestHarness>>;

    const register = async (config: Record<string, unknown>): Promise<unknown[]> => {
      harness = await createTestHarness({
        prefix: 'catode-bridge-restart-',
        plugins: [rendererBridgePlugin],
        configRaw: { 'renderer-bridge': config },
      });
      await rendererBridgePlugin.onRegister?.(harness.pluginContextFor('renderer-bridge'));
      const requested: unknown[] = [];
      harness.bus.on(
        'renderer-bridge:restart-requested',
        (target) => {
          requested.push(target);
        },
      );
      return requested;
    };

    afterEach(async () => {
      await harness.cleanup();
    });

    it(
      'asks every renderer, or the one that is named',
      async () => {
        const requested = await register({});
        await harness.commands.execute(cmd(
          'renderer-bridge:restart-renderers',
          {},
        ));
        await harness.commands.execute(cmd(
          'renderer-bridge:restart-renderers',
          { renderer: 'kitchen' },
        ));
        expect(requested).toEqual([
          {},
          { renderer: 'kitchen' },
        ]);
      },
    );

    it(
      'refuses a name that is not a renderer name',
      async () => {
        await register({});
        await expect(harness.commands.execute({ 'renderer-bridge:restart-renderers': { renderer: 'Kitchen TV' } }))
          .rejects.toMatchObject({ name: 'InvalidCommandArgsError' });
      },
    );

    it(
      'does not exist while the bridge is disabled',
      async () => {
        await register({ enabled: false });
        expect(harness.commands.getDefinition('renderer-bridge:restart-renderers')).toBeUndefined();
      },
    );
  },
);

describe(
  'renderer-bridge:identify-renderers',
  () => {
    let harness: Awaited<ReturnType<typeof createTestHarness>>;

    const register = async (config: Record<string, unknown>): Promise<unknown[]> => {
      harness = await createTestHarness({
        prefix: 'catode-bridge-identify-',
        plugins: [rendererBridgePlugin],
        configRaw: { 'renderer-bridge': config },
      });
      await rendererBridgePlugin.onRegister?.(harness.pluginContextFor('renderer-bridge'));
      const requested: unknown[] = [];
      harness.bus.on(
        'renderer-bridge:identify-requested',
        (request) => {
          requested.push(request);
        },
      );
      return requested;
    };

    afterEach(async () => {
      await harness.cleanup();
    });

    it(
      'asks every renderer for 30 seconds, or the one that is named for the duration given',
      async () => {
        const requested = await register({});
        await harness.commands.execute(cmd(
          'renderer-bridge:identify-renderers',
          {},
        ));
        await harness.commands.execute(cmd(
          'renderer-bridge:identify-renderers',
          {
            renderer: 'kitchen',
            duration: '2m',
          },
        ));
        expect(requested).toEqual([
          { durationMs: 30_000 },
          {
            renderer: 'kitchen',
            durationMs: 120_000,
          },
        ]);
      },
    );

    it.each([
      [
        'a name that is not a renderer name',
        { renderer: 'Kitchen TV' },
      ],
      [
        'a duration without a unit',
        { duration: '10' },
      ],
      [
        'a duration that is no duration',
        { duration: 'a while' },
      ],
    ])(
      'refuses %s',
      async (
        _what,
        args,
      ) => {
        const requested = await register({});
        await expect(harness.commands.execute({ 'renderer-bridge:identify-renderers': args }))
          .rejects.toMatchObject({ name: 'InvalidCommandArgsError' });
        expect(requested).toEqual([]);
      },
    );

    it(
      'does not exist while the bridge is disabled',
      async () => {
        await register({ enabled: false });
        expect(harness.commands.getDefinition('renderer-bridge:identify-renderers')).toBeUndefined();
      },
    );
  },
);
