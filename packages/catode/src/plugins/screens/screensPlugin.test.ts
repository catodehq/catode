import { rm } from 'node:fs/promises';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { PluginManager } from '@/core/plugin';
import { createTestHarness } from '@/core/testing';
import { plugin as channelsPlugin } from '@/plugins/channels';
import type { Channel } from '@/plugins/channels';
import { screensPlugin } from './screensPlugin';
import type { ScreensState } from './types';

const newsChannel: Channel = {
  name: 'news',
  url: 'https://example.com/news',
  privileged: false,
  interactive: false,
};
const cookingChannel: Channel = {
  name: 'cooking',
  url: 'https://example.com/cooking',
  privileged: false,
  interactive: false,
};

const setupHarness = async (): Promise<{
  harness: Awaited<ReturnType<typeof createTestHarness>>;
  manager: PluginManager;
}> => {
  const harness = await createTestHarness({ prefix: 'catode-screens-' });
  const manager = new PluginManager(harness.managerContext);
  manager.register(channelsPlugin);
  manager.register(screensPlugin);
  await manager.startAll();
  await harness.commands.execute({ 'channels:create': newsChannel });
  await harness.commands.execute({ 'channels:create': cookingChannel });
  return {
    harness,
    manager,
  };
};

describe(
  'ScreensPlugin',
  () => {
    let dataDir: string;

    beforeEach(() => {
      dataDir = '';
      vi.useRealTimers();
    });

    afterEach(async () => {
      vi.useRealTimers();
      if (dataDir) {
        await rm(
          dataDir,
          {
            recursive: true,
            force: true,
          },
        );
      }
    });

    it(
      'display puts a channel on a screen',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: 'news',
          },
        });

        const state = harness.store.slice<ScreensState>('screens').get();
        expect(state.main).toEqual({ channel: 'news' });
      },
    );

    it(
      'display with channel=null clears the screen',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: 'news',
          },
        });
        await harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: null,
          },
        });

        const state = harness.store.slice<ScreensState>('screens').get();
        expect(state.main).toBeUndefined();
      },
    );

    it(
      'display rejects an unknown channel',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await expect(harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: 'ghost',
          },
        })).rejects.toThrow(/Channel 'ghost' not found/);
      },
    );

    it(
      'display passes env through to the screen entry',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: 'news',
            env: {
              resumesAt: '2026-05-10T15:00:00Z',
              countdownSeconds: 300,
            },
          },
        });

        const state = harness.store.slice<ScreensState>('screens').get();
        expect(state.main).toEqual({
          channel: 'news',
          env: {
            resumesAt: '2026-05-10T15:00:00Z',
            countdownSeconds: 300,
          },
        });
      },
    );

    it(
      'redisplaying without env drops the previous env',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: 'news',
            env: { foo: 'bar' },
          },
        });
        await harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: 'cooking',
          },
        });

        const state = harness.store.slice<ScreensState>('screens').get();
        expect(state.main).toEqual({ channel: 'cooking' });
      },
    );

    it(
      'flash carries env through to the flash:<screen> entry',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'screens:flash': {
            screen: 'main',
            channel: 'news',
            duration: '1m',
            env: { headline: 'Breaking' },
          },
        });

        const state = harness.store.slice<ScreensState>('screens').get();
        expect(state['flash:main']).toEqual({
          channel: 'news',
          env: { headline: 'Breaking' },
        });
      },
    );

    it(
      'display merges channel.env (defaults) with the per-display env (overrides)',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-screens-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(screensPlugin);
        await manager.startAll();
        await harness.commands.execute({
          'channels:create': {
            name: 'countdown',
            url: 'https://example.com/countdown',
            env: {
              theme: 'dark',
              durationSeconds: 60,
            },
          },
        });

        await harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: 'countdown',
          },
        });
        expect(harness.store.slice<ScreensState>('screens').get().main?.env).toEqual({
          theme: 'dark',
          durationSeconds: 60,
        });

        await harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: 'countdown',
            env: {
              durationSeconds: 300,
              resumesAt: '2026-05-10T15:00:00Z',
            },
          },
        });
        expect(harness.store.slice<ScreensState>('screens').get().main?.env).toEqual({
          theme: 'dark',
          durationSeconds: 300,
          resumesAt: '2026-05-10T15:00:00Z',
        });
      },
    );

    it(
      'flash also merges channel.env with the per-flash env',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-screens-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(channelsPlugin);
        manager.register(screensPlugin);
        await manager.startAll();
        await harness.commands.execute({
          'channels:create': {
            name: 'breaking',
            url: 'https://example.com/breaking',
            env: { color: 'red' },
          },
        });

        await harness.commands.execute({
          'screens:flash': {
            screen: 'main',
            channel: 'breaking',
            duration: '1m',
            env: { headline: 'Earthquake' },
          },
        });

        expect(harness.store.slice<ScreensState>('screens').get()['flash:main']?.env).toEqual({
          color: 'red',
          headline: 'Earthquake',
        });
      },
    );

    it(
      'display without channel.env or override leaves env undefined',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: 'news',
          },
        });

        expect(harness.store.slice<ScreensState>('screens').get().main).toEqual({
          channel: 'news',
        });
      },
    );

    it(
      'refresh emits screens:refreshed without changing state',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: 'news',
          },
        });
        const before = harness.store.slice<ScreensState>('screens').get().main;

        const refreshes: Array<{ screen: string }> = [];
        harness.bus.on(
          'screens:refreshed',
          (payload) => {
            refreshes.push(payload);
          },
        );

        await harness.commands.execute({
          'screens:refresh': { screen: 'main' },
        });

        expect(refreshes).toEqual([{ screen: 'main' }]);
        expect(harness.store.slice<ScreensState>('screens').get().main).toBe(before);
      },
    );

    it(
      'refresh on a screen with no channel throws',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await expect(harness.commands.execute({
          'screens:refresh': { screen: 'main' },
        })).rejects.toThrow(/No channel displayed on 'main' to refresh/);
      },
    );

    it(
      'flash displays on flash:<screen> without touching the base screen',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: 'cooking',
          },
        });
        await harness.commands.execute({
          'screens:flash': {
            screen: 'main',
            channel: 'news',
            duration: '1m',
          },
        });

        const state = harness.store.slice<ScreensState>('screens').get();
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
          'screens:flash': {
            screen: 'main',
            channel: 'news',
            duration: '5s',
          },
        });
        expect(harness.store.slice<ScreensState>('screens').get()['flash:main']).toBeDefined();

        await vi.advanceTimersByTimeAsync(5000);
        expect(harness.store.slice<ScreensState>('screens').get()['flash:main']).toBeUndefined();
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
          'screens:flash': {
            screen: 'main',
            channel: 'news',
            until: '16:00',
          },
        });
        expect(harness.store.slice<ScreensState>('screens').get()['flash:main']).toBeDefined();

        await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000);
        expect(harness.store.slice<ScreensState>('screens').get()['flash:main']).toBeUndefined();
      },
    );

    it(
      'a second flash on the same screen replaces the first and resets the timer',
      async () => {
        vi.useFakeTimers();
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'screens:flash': {
            screen: 'main',
            channel: 'news',
            duration: '5s',
          },
        });
        await vi.advanceTimersByTimeAsync(2000);
        await harness.commands.execute({
          'screens:flash': {
            screen: 'main',
            channel: 'cooking',
            duration: '5s',
          },
        });

        expect(harness.store.slice<ScreensState>('screens').get()['flash:main']?.channel).toBe('cooking');

        await vi.advanceTimersByTimeAsync(3000);
        expect(harness.store.slice<ScreensState>('screens').get()['flash:main']?.channel).toBe('cooking');

        await vi.advanceTimersByTimeAsync(3000);
        expect(harness.store.slice<ScreensState>('screens').get()['flash:main']).toBeUndefined();
      },
    );

    it(
      'cancel-flash clears the entry and the timer',
      async () => {
        vi.useFakeTimers();
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'screens:flash': {
            screen: 'main',
            channel: 'news',
            duration: '1m',
          },
        });
        await harness.commands.execute({
          'screens:cancel-flash': { screen: 'main' },
        });

        expect(harness.store.slice<ScreensState>('screens').get()['flash:main']).toBeUndefined();

        const observed = vi.fn();
        harness.bus.observe(observed);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(observed).not.toHaveBeenCalled();
      },
    );

    it(
      'cancel-flash on a screen with no flash is a no-op',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        const observed = vi.fn();
        harness.bus.observe(observed);
        await harness.commands.execute({
          'screens:cancel-flash': { screen: 'main' },
        });
        expect(observed).not.toHaveBeenCalled();
      },
    );

    it(
      'directly displaying null on flash:<screen> also cancels the timer',
      async () => {
        vi.useFakeTimers();
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'screens:flash': {
            screen: 'main',
            channel: 'news',
            duration: '1m',
          },
        });
        await harness.commands.execute({
          'screens:display': {
            screen: 'flash:main',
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
          'screens:flash': {
            screen: 'main',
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
          'screens:flash': {
            screen: 'main',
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
          'screens:flash': {
            screen: 'main',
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
          'screens:flash': {
            screen: 'main',
            channel: 'news',
            duration: 'whenever',
          },
        })).rejects.toThrow(/Invalid duration/);
      },
    );

    it(
      'persists screen assignments across restart',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: 'cooking',
          },
        });
        await harness.store.flush();

        const second = await createTestHarness({
          prefix: 'catode-screens-',
          dataDir,
        });
        const restarted = new PluginManager(second.managerContext);
        restarted.register(channelsPlugin);
        restarted.register(screensPlugin);
        await restarted.setupAll();
        await second.store.rehydrate();
        await restarted.startAll();

        expect(second.store.slice<ScreensState>('screens').get().main?.channel).toBe('cooking');
      },
    );

    it(
      'clears stale flash:* entries on startup (flashes are not preserved across restart)',
      async () => {
        const { harness } = await setupHarness();
        dataDir = harness.dataDir;

        await harness.commands.execute({
          'screens:display': {
            screen: 'main',
            channel: 'cooking',
          },
        });
        await harness.commands.execute({
          'screens:flash': {
            screen: 'main',
            channel: 'news',
            duration: '1m',
          },
        });
        await harness.store.flush();

        const second = await createTestHarness({
          prefix: 'catode-screens-',
          dataDir,
        });
        const restarted = new PluginManager(second.managerContext);
        restarted.register(channelsPlugin);
        restarted.register(screensPlugin);
        await restarted.setupAll();
        await second.store.rehydrate();
        await restarted.startAll();

        const state = second.store.slice<ScreensState>('screens').get();
        expect(state.main?.channel).toBe('cooking');
        expect(state['flash:main']).toBeUndefined();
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
          'screens:flash': {
            screen: 'main',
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
