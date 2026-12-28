import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import type { EventBus } from '@/core/events';
import { PluginManager } from '@/core/plugin';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { plugin as addressesPlugin } from '@/plugins/addresses';
import { plugin as certsPlugin } from '@/plugins/certs';
import { plugin as channelsPlugin } from '@/plugins/channels';
import { plugin as cronPlugin } from '@/plugins/cron';
import { plugin as hostInfoPlugin } from '@/plugins/host-info';
import { plugin as layersPlugin } from '@/plugins/layers';
import { plugin as layoutsPlugin } from '@/plugins/layouts';
import { plugin as lockPlugin } from '@/plugins/lock';
import { plugin as managedChannelsPlugin } from '@/plugins/managed-channels';
import { plugin as notificationsPlugin } from '@/plugins/notifications';
import { plugin as outputsPlugin } from '@/plugins/outputs';
import { plugin as rendererBridgePlugin } from '@/plugins/renderer-bridge';
import { MOCK_RENDERER_TEST_PORT } from '@/test-fixtures/ports';
import { mockRendererPlugin } from './mockRendererPlugin';
import { handleMessage } from './runtime';
import type { MockRendererState } from './types';

const TEST_URL = `ws://127.0.0.1:${String(MOCK_RENDERER_TEST_PORT)}/`;

const collectEvents = (bus: EventBus): { events: Array<{ name: string;
  payload: unknown; }>;
stop: () => void; } => {
  const events: Array<{ name: string;
    payload: unknown; }> = [];
  const stop = bus.observe((
    name,
    payload,
  ) => {
    events.push({
      name,
      payload,
    });
  });
  return {
    events,
    stop,
  };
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

describe(
  'MockRendererPlugin',
  () => {
    describe(
      'handleMessage',
      () => {
        it(
          'emits state-synced for a state_sync message',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-mock-' });
            try {
              const {
                events,
                stop,
              } = collectEvents(harness.bus);

              handleMessage(
                harness.bus,
                JSON.stringify({
                  type: 'state_sync',
                  payload: {
                    channels: {},
                    outputs: {},
                    layouts: {},
                  },
                }),
                harness.logger,
              );

              expect(events).toEqual([
                {
                  name: 'mock-renderer:state-synced',
                  payload: {
                    channels: {},
                    outputs: {},
                    layouts: {},
                  },
                },
              ]);
              stop();
            } finally {
              await harness.cleanup();
            }
          },
        );

        it(
          'emits refresh-received for a refresh message',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-mock-' });
            try {
              const {
                events,
                stop,
              } = collectEvents(harness.bus);

              handleMessage(
                harness.bus,
                JSON.stringify({
                  type: 'refresh',
                  payload: { output: 'main' },
                }),
                harness.logger,
              );

              expect(events).toEqual([
                {
                  name: 'mock-renderer:refresh-received',
                  payload: { output: 'main' },
                },
              ]);
              stop();
            } finally {
              await harness.cleanup();
            }
          },
        );

        it(
          'drops malformed JSON without throwing',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-mock-' });
            try {
              const {
                events,
                stop,
              } = collectEvents(harness.bus);
              handleMessage(
                harness.bus,
                'not json',
                harness.logger,
              );
              expect(events).toEqual([]);
              stop();
            } finally {
              await harness.cleanup();
            }
          },
        );

        it(
          'drops messages without a type field',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-mock-' });
            try {
              const {
                events,
                stop,
              } = collectEvents(harness.bus);
              handleMessage(
                harness.bus,
                JSON.stringify({ payload: {} }),
                harness.logger,
              );
              expect(events).toEqual([]);
              stop();
            } finally {
              await harness.cleanup();
            }
          },
        );

        it(
          'drops messages with an unknown type',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-mock-' });
            try {
              const {
                events,
                stop,
              } = collectEvents(harness.bus);
              handleMessage(
                harness.bus,
                JSON.stringify({
                  type: 'nope',
                  payload: {},
                }),
                harness.logger,
              );
              expect(events).toEqual([]);
              stop();
            } finally {
              await harness.cleanup();
            }
          },
        );
      },
    );

    describe(
      'reducer',
      () => {
        let harness: TestHarness;

        beforeEach(async () => {
          harness = await createTestHarness({ prefix: 'catode-mock-' });
          const manager = new PluginManager(harness.managerContext);
          manager.register({ name: 'renderer-bridge' });
          manager.register(mockRendererPlugin);
          await manager.setupAll();
        });

        afterEach(async () => {
          await harness.cleanup();
        });

        it(
          'flips connected on connected/disconnected events',
          () => {
            const slice = harness.store.slice<MockRendererState>('mock-renderer');
            expect(slice.get().connected).toBe(false);

            harness.bus.emit(
              'mock-renderer:connected',
              {},
            );
            expect(slice.get().connected).toBe(true);

            harness.bus.emit(
              'mock-renderer:disconnected',
              {},
            );
            expect(slice.get().connected).toBe(false);
          },
        );

        it(
          'counts state_syncs and stores the latest payload',
          () => {
            const slice = harness.store.slice<MockRendererState>('mock-renderer');

            harness.bus.emit(
              'mock-renderer:state-synced',
              {
                channels: {},
                outputs: {},
                layouts: {},
              },
            );
            harness.bus.emit(
              'mock-renderer:state-synced',
              {
                channels: {
                  news: {
                    name: 'news',
                    url: 'https://example.com',
                  },
                },
                outputs: {},
                layouts: {},
              },
            );

            const state = slice.get();
            expect(state.stateSyncCount).toBe(2);
            expect(state.lastStateSync?.channels.news?.url).toBe('https://example.com');
          },
        );

        it(
          'counts refresh signals and stores the latest output',
          () => {
            const slice = harness.store.slice<MockRendererState>('mock-renderer');

            harness.bus.emit(
              'mock-renderer:refresh-received',
              { output: 'main' },
            );
            harness.bus.emit(
              'mock-renderer:refresh-received',
              { output: 'kitchen' },
            );

            const state = slice.get();
            expect(state.refreshCount).toBe(2);
            expect(state.lastRefreshOutput).toBe('kitchen');
          },
        );
      },
    );

    describe(
      'end-to-end with the bridge',
      () => {
        let harness: TestHarness;
        let manager: PluginManager;

        beforeEach(async () => {
          harness = await createTestHarness({
            prefix: 'catode-mock-e2e-',
            configRaw: {
              'renderer-bridge': {
                host: '127.0.0.1',
                port: MOCK_RENDERER_TEST_PORT,
              },
              'mock-renderer': {
                enabled: true,
                url: TEST_URL,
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
          manager.register(cronPlugin);
          manager.register(certsPlugin);
          manager.register(hostInfoPlugin);
          manager.register(addressesPlugin);
          manager.register(rendererBridgePlugin);
          manager.register(mockRendererPlugin);
          harness.config.finalize(harness.logger);
          await manager.setupAll();
          await manager.startAll();

          const slice = harness.store.slice<MockRendererState>('mock-renderer');
          await waitFor(() => (slice.get().connected ? true : undefined));
        });

        afterEach(async () => {
          await manager.stopAll();
          await harness.cleanup();
        });

        it(
          'receives an initial state_sync on connect',
          () => {
            const slice = harness.store.slice<MockRendererState>('mock-renderer');
            const state = slice.get();
            expect(state.connected).toBe(true);
            expect(state.stateSyncCount).toBeGreaterThanOrEqual(1);
            expect(state.lastStateSync).not.toBeNull();
          },
        );

        it(
          'receives a state_sync after a channel is created',
          async () => {
            const slice = harness.store.slice<MockRendererState>('mock-renderer');
            const before = slice.get().stateSyncCount;

            await harness.commands.execute({
              'managed-channels:create': {
                name: 'news',
                url: 'https://example.com/news',
              },
            });

            await waitFor(() => (slice.get().stateSyncCount > before ? true : undefined));
            expect(slice.get().lastStateSync?.channels.news?.url).toBe('https://example.com/news');
          },
        );

        it(
          'receives a refresh signal when outputs:refresh fires',
          async () => {
            const slice = harness.store.slice<MockRendererState>('mock-renderer');

            await harness.commands.execute({
              'managed-channels:create': {
                name: 'news',
                url: 'https://example.com/news',
              },
            });
            await harness.commands.execute({
              'outputs:display': {
                output: 'main',
                channel: 'news',
              },
            });
            const before = slice.get().refreshCount;

            await harness.commands.execute({
              'outputs:refresh': { output: 'main' },
            });

            await waitFor(() => (slice.get().refreshCount > before ? true : undefined));
            expect(slice.get().lastRefreshOutput).toBe('main');
          },
        );
      },
    );
  },
);
