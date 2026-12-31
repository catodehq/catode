import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { PluginManager } from '@/core/plugin';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';
import { plugin as channelsPlugin } from '@/plugins/channels';
import { plugin as managedChannelsPlugin } from '@/plugins/managed-channels';
import type { ManagedChannel } from '@/plugins/managed-channels';
import { outputsPlugin } from './outputsPlugin';
import type { OutputsState } from './types';

const newsChannel: ManagedChannel = {
  name: 'news',
  url: 'https://example.com/news',
  privileged: false,
  interactive: false,
};
const cookingChannel: ManagedChannel = {
  name: 'cooking',
  url: 'https://example.com/cooking',
  privileged: false,
  interactive: false,
};

const setupHarness = async (): Promise<{
  harness: Awaited<ReturnType<typeof createTestHarness>>;
  manager: PluginManager;
}> => {
  const harness = await createTestHarness({ prefix: 'catode-outputs-' });
  const manager = new PluginManager(harness.managerContext);
  manager.register(channelsPlugin);
  manager.register(managedChannelsPlugin);
  manager.register(outputsPlugin);
  await manager.startAll();
  await harness.commands.execute({ 'managed-channels:create': newsChannel });
  await harness.commands.execute({ 'managed-channels:create': cookingChannel });
  return {
    harness,
    manager,
  };
};

describe(
  'OutputsPlugin',
  () => {
    let dataDir: string;

    beforeEach(() => {
      dataDir = '';
      vi.useRealTimers();
    });

    afterEach(async () => {
      vi.useRealTimers();
      if (dataDir) {
        await removeTestDataDir(dataDir);
      }
    });

    it(
      'display puts a channel on an output',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: 'news',
          },
        });

        const state = harness.store.slice<OutputsState>('outputs').get();
        expect(state.main).toEqual({ channel: 'news' });
      },
    );

    it(
      'display with channel=null clears the output',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: 'news',
          },
        });
        await harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: null,
          },
        });

        const state = harness.store.slice<OutputsState>('outputs').get();
        expect(state.main).toBeUndefined();
      },
    );

    it(
      'display rejects an unknown channel',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await expect(harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: 'ghost',
          },
        })).rejects.toThrow(/Channel 'ghost' not found/);
      },
    );

    it(
      'display passes variables through to the output entry',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: 'news',
            variables: {
              resumesAt: '2026-05-10T15:00:00Z',
              countdownSeconds: 300,
            },
          },
        });

        const state = harness.store.slice<OutputsState>('outputs').get();
        expect(state.main).toEqual({
          channel: 'news',
          variables: {
            resumesAt: '2026-05-10T15:00:00Z',
            countdownSeconds: 300,
          },
        });
      },
    );

    it(
      'redisplaying without variables drops the previous variables',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: 'news',
            variables: { foo: 'bar' },
          },
        });
        await harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: 'cooking',
          },
        });

        const state = harness.store.slice<OutputsState>('outputs').get();
        expect(state.main).toEqual({ channel: 'cooking' });
      },
    );

    it(
      'flash carries variables through to the flash:<output> entry',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'news',
            duration: '1m',
            variables: { headline: 'Breaking' },
          },
        });

        const state = harness.store.slice<OutputsState>('outputs').get();
        expect(state['flash:main']).toEqual({
          channel: 'news',
          variables: { headline: 'Breaking' },
        });
      },
    );

    it(
      'an output holds only the variables set on it, never a copy of the channel variables',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;
        await harness.commands.execute({
          'managed-channels:update': {
            name: 'news',
            patch: {
              variables: {
                theme: 'dark',
                durationSeconds: 60,
              },
            },
          },
        });

        await harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: 'news',
          },
        });
        await harness.commands.execute({
          'outputs:display': {
            output: 'side',
            channel: 'news',
            variables: { durationSeconds: 300 },
          },
        });
        await harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'news',
            duration: '1m',
            variables: { headline: 'Earthquake' },
          },
        });

        expect(harness.store.slice<OutputsState>('outputs').get()).toEqual({
          main: { channel: 'news' },
          side: {
            channel: 'news',
            variables: { durationSeconds: 300 },
          },
          'flash:main': {
            channel: 'news',
            variables: { headline: 'Earthquake' },
          },
        });
      },
    );

    it(
      'display without variables leaves variables undefined',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: 'news',
          },
        });

        expect(harness.store.slice<OutputsState>('outputs').get().main).toEqual({
          channel: 'news',
        });
      },
    );

    it(
      'refresh emits outputs:refreshed without changing state',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: 'news',
          },
        });
        const before = harness.store.slice<OutputsState>('outputs').get().main;

        const refreshes: Array<{ output: string }> = [];
        harness.bus.on(
          'outputs:refreshed',
          (payload) => {
            refreshes.push(payload);
          },
        );

        await harness.commands.execute({
          'outputs:refresh': { output: 'main' },
        });

        expect(refreshes).toEqual([{ output: 'main' }]);
        expect(harness.store.slice<OutputsState>('outputs').get().main).toBe(before);
      },
    );

    it(
      'refresh on an output with no channel throws',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await expect(harness.commands.execute({
          'outputs:refresh': { output: 'main' },
        })).rejects.toThrow(/No channel displayed on 'main' to refresh/);
      },
    );

    it(
      'flash displays on flash:<output> without touching the base output',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: 'cooking',
          },
        });
        await harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'news',
            duration: '1m',
          },
        });

        const state = harness.store.slice<OutputsState>('outputs').get();
        expect(state.main?.channel).toBe('cooking');
        expect(state['flash:main']?.channel).toBe('news');
      },
    );

    it(
      'flash auto-clears after the duration elapses',
      async () => {
        vi.useFakeTimers();
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'news',
            duration: '5s',
          },
        });
        expect(harness.store.slice<OutputsState>('outputs').get()['flash:main']).toBeDefined();

        await vi.advanceTimersByTimeAsync(5000);
        expect(harness.store.slice<OutputsState>('outputs').get()['flash:main']).toBeUndefined();
      },
    );

    it(
      'flash auto-clears at a wall-clock `until` time',
      async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(
          2026,
          4,
          20,
          14,
          0,
          0,
          0,
        ));
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'news',
            until: '16:00',
          },
        });
        expect(harness.store.slice<OutputsState>('outputs').get()['flash:main']).toBeDefined();

        await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000);
        expect(harness.store.slice<OutputsState>('outputs').get()['flash:main']).toBeUndefined();
      },
    );

    it(
      'a second flash on the same output replaces the first and resets the timer',
      async () => {
        vi.useFakeTimers();
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'news',
            duration: '5s',
          },
        });
        await vi.advanceTimersByTimeAsync(2000);
        await harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'cooking',
            duration: '5s',
          },
        });

        expect(harness.store.slice<OutputsState>('outputs').get()['flash:main']?.channel).toBe('cooking');

        await vi.advanceTimersByTimeAsync(3000);
        expect(harness.store.slice<OutputsState>('outputs').get()['flash:main']?.channel).toBe('cooking');

        await vi.advanceTimersByTimeAsync(3000);
        expect(harness.store.slice<OutputsState>('outputs').get()['flash:main']).toBeUndefined();
      },
    );

    it(
      'cancel-flash clears the entry and the timer',
      async () => {
        vi.useFakeTimers();
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'news',
            duration: '1m',
          },
        });
        await harness.commands.execute({
          'outputs:cancel-flash': { output: 'main' },
        });

        expect(harness.store.slice<OutputsState>('outputs').get()['flash:main']).toBeUndefined();

        const observed = vi.fn();
        harness.bus.observe(observed);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(observed).not.toHaveBeenCalled();
      },
    );

    it(
      'cancel-flash on an output with no flash is a no-op',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        const observed = vi.fn();
        harness.bus.observe(observed);
        await harness.commands.execute({
          'outputs:cancel-flash': { output: 'main' },
        });
        expect(observed).not.toHaveBeenCalled();
      },
    );

    it(
      'directly displaying null on flash:<output> also cancels the timer',
      async () => {
        vi.useFakeTimers();
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'news',
            duration: '1m',
          },
        });
        await harness.commands.execute({
          'outputs:display': {
            output: 'flash:main',
            channel: null,
          },
        });

        const observed = vi.fn();
        harness.bus.observe(observed);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(observed).not.toHaveBeenCalled();
      },
    );

    it(
      'flash rejects an unknown channel',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await expect(harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'ghost',
            duration: '1s',
          },
        })).rejects.toThrow(/Channel 'ghost' not found/);
      },
    );

    it(
      'flash rejects payloads with both duration and until',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await expect(harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'news',
            duration: '1s',
            until: '5pm',
          },
        })).rejects.toThrow(/Invalid args/);
      },
    );

    it(
      'flash rejects payloads with neither duration nor until',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await expect(harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'news',
          },
        })).rejects.toThrow(/Invalid args/);
      },
    );

    it(
      'flash rejects an unparseable duration at the handler boundary',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await expect(harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'news',
            duration: 'whenever',
          },
        })).rejects.toThrow(/Invalid duration/);
      },
    );

    it(
      'persists output assignments across restart',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: 'cooking',
          },
        });
        await harness.store.flush();

        const second = await createTestHarness({
          prefix: 'catode-outputs-',
          dataDir,
        });
        const restarted = new PluginManager(second.managerContext);
        restarted.register(channelsPlugin);
        restarted.register(managedChannelsPlugin);
        restarted.register(outputsPlugin);
        await restarted.setupAll();
        await second.store.rehydrate();
        await restarted.startAll();

        expect(second.store.slice<OutputsState>('outputs').get().main?.channel).toBe('cooking');
      },
    );

    it(
      'clears stale flash:* entries on startup (flashes are not preserved across restart)',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: 'cooking',
          },
        });
        await harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'news',
            duration: '1m',
          },
        });
        await harness.store.flush();

        const second = await createTestHarness({
          prefix: 'catode-outputs-',
          dataDir,
        });
        const restarted = new PluginManager(second.managerContext);
        restarted.register(channelsPlugin);
        restarted.register(managedChannelsPlugin);
        restarted.register(outputsPlugin);
        await restarted.setupAll();
        await second.store.rehydrate();
        await restarted.startAll();

        const state = second.store.slice<OutputsState>('outputs').get();
        expect(state.main?.channel).toBe('cooking');
        expect(state['flash:main']).toBeUndefined();
      },
    );

    it(
      'a channel update does not touch the outputs showing it',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;
        await harness.commands.execute({
          'outputs:display': {
            output: 'main',
            channel: 'news',
            variables: { city: 'Bern' },
          },
        });
        const before = harness.store.slice<OutputsState>('outputs').get();

        await harness.commands.execute({
          'managed-channels:update': {
            name: 'news',
            patch: {
              url: 'https://example.com/other',
              variables: { city: 'Zurich' },
            },
          },
        });

        expect(harness.store.slice<OutputsState>('outputs').get()).toBe(before);
      },
    );

    it(
      'no flash timer fires after shutdown',
      async () => {
        vi.useFakeTimers();
        const {
          harness,
          manager,
        } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'outputs:flash': {
            output: 'main',
            channel: 'news',
            duration: '1m',
          },
        });

        await manager.stopAll();
        harness.scheduler.stop();

        const observed = vi.fn();
        harness.bus.observe(observed);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(observed).not.toHaveBeenCalled();
      },
    );
  },
);
