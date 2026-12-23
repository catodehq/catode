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
import type { TestHarness } from '@/core/testing';
import { plugin as channelsPlugin } from '@/plugins/channels';
import { plugin as managedChannelsPlugin } from '@/plugins/managed-channels';
import { lockPlugin } from './lockPlugin';
import type { LockState } from './types';

const setup = async (): Promise<{
  harness: TestHarness;
  manager: PluginManager;
}> => {
  const harness = await createTestHarness({ prefix: 'catode-lock-' });
  const manager = new PluginManager(harness.managerContext);
  manager.register(channelsPlugin);
  manager.register(managedChannelsPlugin);
  manager.register(lockPlugin);
  await manager.startAll();
  return {
    harness,
    manager,
  };
};

const createChannel = async (
  harness: TestHarness,
  name: string,
  env?: Record<string, unknown>,
): Promise<void> => {
  await harness.commands.execute({
    'managed-channels:create': {
      name,
      url: `https://example.com/${name}`,
      ...(env === undefined ? {} : { env }),
    },
  });
};

const getLockState = (harness: TestHarness): LockState =>
  harness.store.slice<LockState>('lock').get();

describe(
  'LockPlugin',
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
      'lock command',
      () => {
        it(
          'flips state.locked to true and emits lock:locked',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            const observed = vi.fn();
            harness.bus.on(
              'lock:locked',
              observed,
            );

            await harness.commands.execute({ lock: {} });

            expect(getLockState(harness).locked).toBe(true);
            expect(observed).toHaveBeenCalledOnce();
          },
        );

        it(
          'with no channel setting, slice has no channel/env',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({ lock: {} });

            const state = getLockState(harness);
            expect(state.channel).toBeUndefined();
            expect(state.env).toBeUndefined();
          },
        );

        it(
          'projects channel setting into the slice',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await createChannel(
              harness,
              'lockscreen',
            );
            await harness.settings.update(
              'lock',
              { channel: 'lockscreen' },
            );

            await harness.commands.execute({ lock: {} });

            const state = getLockState(harness);
            expect(state.locked).toBe(true);
            expect(state.channel).toBe('lockscreen');
            expect(state.env).toBeUndefined();
          },
        );

        it(
          'holds only settings.env, never a copy of the channel env',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await createChannel(
              harness,
              'lockscreen',
              {
                theme: 'dark',
                retries: 1,
              },
            );
            await harness.settings.update(
              'lock',
              {
                channel: 'lockscreen',
                env: {
                  retries: 3,
                  message: 'Locked',
                },
              },
            );

            await harness.commands.execute({ lock: {} });

            expect(getLockState(harness).env).toEqual({
              retries: 3,
              message: 'Locked',
            });
          },
        );

        it(
          'has no env when settings has none',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await createChannel(
              harness,
              'lockscreen',
              { theme: 'dark' },
            );
            await harness.settings.update(
              'lock',
              { channel: 'lockscreen' },
            );

            await harness.commands.execute({ lock: {} });

            expect(getLockState(harness).env).toBeUndefined();
          },
        );

        it(
          'uses settings.env when channel has no env',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await createChannel(
              harness,
              'lockscreen',
            );
            await harness.settings.update(
              'lock',
              {
                channel: 'lockscreen',
                env: { message: 'Locked' },
              },
            );

            await harness.commands.execute({ lock: {} });

            expect(getLockState(harness).env).toEqual({ message: 'Locked' });
          },
        );

        it(
          'ignores env if no channel is configured',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.settings.update(
              'lock',
              { env: { message: 'orphan' } },
            );

            await harness.commands.execute({ lock: {} });

            const state = getLockState(harness);
            expect(state.channel).toBeUndefined();
            expect(state.env).toBeUndefined();
          },
        );

        it(
          'keeps the configured channel when nothing provides it any more',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await createChannel(
              harness,
              'ghost',
            );
            await harness.settings.update(
              'lock',
              {
                channel: 'ghost',
                env: { message: 'orphan' },
              },
            );
            harness.bus.emit(
              'channels:provided',
              {
                provider: 'managed-channels',
                prefix: false,
                channels: {},
              },
            );

            await harness.commands.execute({ lock: {} });

            const state = getLockState(harness);
            expect(state).toEqual({
              locked: true,
              channel: 'ghost',
              env: { message: 'orphan' },
            });
          },
        );

        it(
          'reads settings at execute time, not register time',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await createChannel(
              harness,
              'first',
            );
            await createChannel(
              harness,
              'second',
            );

            await harness.settings.update(
              'lock',
              { channel: 'first' },
            );
            await harness.commands.execute({ lock: {} });
            expect(getLockState(harness).channel).toBe('first');

            await harness.commands.execute({ unlock: {} });
            await harness.settings.update(
              'lock',
              { channel: 'second' },
            );
            await harness.commands.execute({ lock: {} });

            expect(getLockState(harness).channel).toBe('second');
          },
        );
      },
    );

    describe(
      'unlock command',
      () => {
        it(
          'flips state.locked to false and emits lock:unlocked',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute({ lock: {} });

            const observed = vi.fn();
            harness.bus.on(
              'lock:unlocked',
              observed,
            );

            await harness.commands.execute({ unlock: {} });

            expect(getLockState(harness).locked).toBe(false);
            expect(observed).toHaveBeenCalledOnce();
          },
        );

        it(
          'clears channel and env from the slice',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await createChannel(
              harness,
              'lockscreen',
            );
            await harness.settings.update(
              'lock',
              {
                channel: 'lockscreen',
                env: { message: 'Locked' },
              },
            );
            await harness.commands.execute({ lock: {} });
            expect(getLockState(harness).channel).toBe('lockscreen');

            await harness.commands.execute({ unlock: {} });

            const state = getLockState(harness);
            expect(state.locked).toBe(false);
            expect(state.channel).toBeUndefined();
            expect(state.env).toBeUndefined();
          },
        );
      },
    );

    describe(
      'auto-unlock',
      () => {
        it(
          'locks without duration/until leaves no scheduler entry',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await harness.commands.execute({ lock: {} });

            expect(harness.scheduler.has('lock:auto-unlock')).toBe(false);
          },
        );

        it(
          'lock with `duration` schedules an unlock that fires after the delay',
          async () => {
            vi.useFakeTimers();
            try {
              const { harness } = await setup();
              dataDir = harness.dataDir;

              await harness.commands.execute({
                lock: { duration: '5s' },
              });
              expect(getLockState(harness).locked).toBe(true);
              expect(harness.scheduler.has('lock:auto-unlock')).toBe(true);

              await vi.advanceTimersByTimeAsync(5000);

              expect(getLockState(harness).locked).toBe(false);
              expect(harness.scheduler.has('lock:auto-unlock')).toBe(false);
            } finally {
              vi.useRealTimers();
            }
          },
        );

        it(
          'lock with `until` schedules an unlock at the wall-clock time',
          async () => {
            vi.useFakeTimers();
            try {
              vi.setSystemTime(new Date(
                2026,
                4,
                20,
                14,
                0,
                0,
                0,
              ));
              const { harness } = await setup();
              dataDir = harness.dataDir;

              await harness.commands.execute({
                lock: { until: '16:00' },
              });
              expect(getLockState(harness).locked).toBe(true);

              await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000);

              expect(getLockState(harness).locked).toBe(false);
            } finally {
              vi.useRealTimers();
            }
          },
        );

        it(
          'manual unlock cancels a pending auto-unlock',
          async () => {
            vi.useFakeTimers();
            try {
              const { harness } = await setup();
              dataDir = harness.dataDir;

              await harness.commands.execute({
                lock: { duration: '1h' },
              });
              expect(harness.scheduler.has('lock:auto-unlock')).toBe(true);

              await harness.commands.execute({ unlock: {} });

              expect(harness.scheduler.has('lock:auto-unlock')).toBe(false);

              const observed = vi.fn();
              harness.bus.on(
                'lock:unlocked',
                observed,
              );
              await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
              expect(observed).not.toHaveBeenCalled();
            } finally {
              vi.useRealTimers();
            }
          },
        );

        it(
          'a rejected lock leaves the pending auto-unlock in place',
          async () => {
            vi.useFakeTimers();
            try {
              const { harness } = await setup();
              dataDir = harness.dataDir;

              await harness.commands.execute({
                lock: { duration: '1h' },
              });

              await expect(harness.commands.execute({
                lock: { until: 'not a time' },
              })).rejects.toThrow();

              expect(harness.scheduler.has('lock:auto-unlock')).toBe(true);
              await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
              expect(getLockState(harness).locked).toBe(false);
            } finally {
              vi.useRealTimers();
            }
          },
        );

        it(
          'a second lock without duration/until cancels the prior auto-unlock',
          async () => {
            vi.useFakeTimers();
            try {
              const { harness } = await setup();
              dataDir = harness.dataDir;

              await harness.commands.execute({
                lock: { duration: '1h' },
              });
              expect(harness.scheduler.has('lock:auto-unlock')).toBe(true);

              await harness.commands.execute({ lock: {} });

              expect(harness.scheduler.has('lock:auto-unlock')).toBe(false);

              const observed = vi.fn();
              harness.bus.on(
                'lock:unlocked',
                observed,
              );
              await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
              expect(observed).not.toHaveBeenCalled();
              expect(getLockState(harness).locked).toBe(true);
            } finally {
              vi.useRealTimers();
            }
          },
        );

        it(
          'a second lock with a new duration replaces the prior timer',
          async () => {
            vi.useFakeTimers();
            try {
              const { harness } = await setup();
              dataDir = harness.dataDir;

              await harness.commands.execute({
                lock: { duration: '1h' },
              });
              await vi.advanceTimersByTimeAsync(30 * 60 * 1000);

              await harness.commands.execute({
                lock: { duration: '10s' },
              });

              await vi.advanceTimersByTimeAsync(10_000);
              expect(getLockState(harness).locked).toBe(false);
            } finally {
              vi.useRealTimers();
            }
          },
        );

        it(
          'rejects payloads with both duration and until',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await expect(harness.commands.execute({
              lock: {
                duration: '5s',
                until: '5pm',
              },
            })).rejects.toThrow(/Invalid args/);
          },
        );

        it(
          'rejects an unparseable duration at the handler boundary',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await expect(harness.commands.execute({
              lock: { duration: 'whenever' },
            })).rejects.toThrow(/Invalid duration/);
          },
        );
      },
    );

    describe(
      'settings',
      () => {
        it(
          'rejects an invalid channel name',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;

            await expect(harness.settings.update(
              'lock',
              { channel: 'has spaces' },
            )).rejects.toThrow();
          },
        );

        it(
          'allows clearing channel by setting it back to undefined',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await createChannel(
              harness,
              'lockscreen',
            );

            await harness.settings.update(
              'lock',
              { channel: 'lockscreen' },
            );
            await harness.commands.execute({ lock: {} });
            expect(getLockState(harness).channel).toBe('lockscreen');

            await harness.commands.execute({ unlock: {} });
            await harness.settings.update(
              'lock',
              { channel: undefined },
            );
            await harness.commands.execute({ lock: {} });

            expect(getLockState(harness).channel).toBeUndefined();
          },
        );

        it(
          'allows clearing channel via null (the JSON-friendly delete sentinel)',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await createChannel(
              harness,
              'lockscreen',
            );

            await harness.settings.update(
              'lock',
              { channel: 'lockscreen' },
            );
            await harness.commands.execute({ lock: {} });
            expect(getLockState(harness).channel).toBe('lockscreen');

            await harness.commands.execute({ unlock: {} });
            await harness.settings.update(
              'lock',
              { channel: null },
            );
            await harness.commands.execute({ lock: {} });

            expect(getLockState(harness).channel).toBeUndefined();
          },
        );
      },
    );
  },
);
