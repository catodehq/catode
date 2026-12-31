import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { z } from 'zod';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import type { SchedulerState } from './types';

type AnyArgs = { args: Record<string, unknown> };

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'nope:not-registered': AnyArgs;
    'sink:run': AnyArgs;
    'test:explode': AnyArgs;
    'test:sink': AnyArgs;
  }
}

const SLICE_NAME = 'scheduler';

const setup = async (options?: { dataDir?: string }): Promise<TestHarness> => {
  const harness = options?.dataDir === undefined
    ? await createTestHarness({ prefix: 'catode-scheduler-' })
    : await createTestHarness({
        prefix: 'catode-scheduler-',
        dataDir: options.dataDir,
      });
  return harness;
};

const registerSinkCommand = (
  harness: TestHarness,
  name: string,
  spy: (args: unknown) => void,
): void => {
  harness.commands.register({
    name,
    description: 'test sink',
    schema: z.record(
      z.string(),
      z.unknown(),
    ),
    handler: spy,
  });
};

const BASE_TIME = 1_700_000_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

describe(
  'Scheduler',
  () => {
    let dataDir: string;

    beforeEach(() => {
      dataDir = '';
    });

    afterEach(async () => {
      vi.useRealTimers();
      if (dataDir) {
        await removeTestDataDir(dataDir);
      }
    });

    describe(
      'scheduleOnce (memory, default)',
      () => {
        it(
          'fires the command after delayMs',
          async () => {
            vi.useFakeTimers();
            const harness = await setup();
            dataDir = harness.dataDir;
            const spy = vi.fn();
            registerSinkCommand(
              harness,
              'test:sink',
              spy,
            );

            harness.scheduler.scheduleOnce({
              id: 'one',
              delayMs: 500,
              command: 'test:sink',
              args: { value: 42 },
            });
            expect(spy).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(500);
            expect(spy).toHaveBeenCalledOnce();
            expect(spy).toHaveBeenCalledWith({ value: 42 });
          },
        );

        it(
          'keeps the command as { name: args }, with empty args when they are left out',
          async () => {
            vi.useFakeTimers();
            const harness = await setup();
            dataDir = harness.dataDir;
            const name: string = 'test:'.concat('sink');

            harness.scheduler.scheduleOnce({
              id: 'with-args',
              delayMs: 500,
              command: 'outputs:cancel-flash',
              args: { output: 'main' },
            });
            harness.scheduler.scheduleOnce({
              id: 'without-args',
              delayMs: 500,
              command: 'unlock',
            });
            harness.scheduler.scheduleOnce({
              id: 'by-name',
              delayMs: 500,
              command: name,
              args: { value: 1 },
            });

            const timers = harness.store.slice<SchedulerState>(SLICE_NAME).get();
            expect(timers['with-args']?.command).toEqual({ 'outputs:cancel-flash': { output: 'main' } });
            expect(timers['without-args']?.command).toEqual({ unlock: {} });
            expect(timers['by-name']?.command).toEqual({ 'test:sink': { value: 1 } });
          },
        );

        it(
          'does not compile for a name that is no command or args that do not fit',
          async () => {
            const harness = await setup();
            dataDir = harness.dataDir;
            const neverCalled = (): void => {
              harness.scheduler.scheduleOnce({
                id: 'one',
                delayMs: 500,
                // @ts-expect-error -- no command has this name
                command: 'outputs:cancel-flsh',
                args: { output: 'main' },
              });
              // @ts-expect-error -- `output` is a string
              harness.scheduler.scheduleOnce({
                id: 'one',
                delayMs: 500,
                command: 'outputs:cancel-flash',
                args: { output: 5 },
              });
              // @ts-expect-error -- `output` is required
              harness.scheduler.scheduleOnce({
                id: 'one',
                delayMs: 500,
                command: 'outputs:cancel-flash',
              });
              harness.scheduler.scheduleOnce({
                id: 'one',
                delayMs: 500,
                // @ts-expect-error -- a command is given by its name
                command: { unlock: {} },
              });
            };
            expect(neverCalled).toBeTypeOf('function');
          },
        );

        it(
          'fires a command that is due in more than 24.8 days when it is due',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const harness = await setup();
            dataDir = harness.dataDir;
            const spy = vi.fn();
            registerSinkCommand(
              harness,
              'test:sink',
              spy,
            );

            harness.scheduler.scheduleOnce({
              id: 'far',
              delayMs: 30 * DAY_MS,
              command: 'test:sink',
              args: { value: 30 },
            });
            await vi.advanceTimersByTimeAsync(1_000);
            expect(spy).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(30 * DAY_MS - 2_000);
            expect(spy).not.toHaveBeenCalled();
            expect(harness.scheduler.has('far')).toBe(true);
            expect(harness.store.slice<SchedulerState>(SLICE_NAME).get().far?.fireAt).toBe(BASE_TIME + 30 * DAY_MS);

            await vi.advanceTimersByTimeAsync(1_000);
            expect(spy).toHaveBeenCalledExactlyOnceWith({ value: 30 });
            expect(harness.scheduler.has('far')).toBe(false);
          },
        );

        it(
          'cancels a command that is due in more than 24.8 days after the first wait',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const harness = await setup();
            dataDir = harness.dataDir;
            const spy = vi.fn();
            registerSinkCommand(
              harness,
              'test:sink',
              spy,
            );

            harness.scheduler.scheduleOnce({
              id: 'far',
              delayMs: 60 * DAY_MS,
              command: 'test:sink',
            });
            await vi.advanceTimersByTimeAsync(30 * DAY_MS);
            harness.scheduler.cancel('far');
            await vi.advanceTimersByTimeAsync(60 * DAY_MS);
            expect(spy).not.toHaveBeenCalled();
            expect(harness.scheduler.has('far')).toBe(false);
          },
        );

        it(
          'records the timer in state.scheduler while pending and removes it on fire',
          async () => {
            vi.useFakeTimers();
            const harness = await setup();
            dataDir = harness.dataDir;
            registerSinkCommand(
              harness,
              'test:sink',
              () => undefined,
            );

            harness.scheduler.scheduleOnce({
              id: 'one',
              delayMs: 500,
              command: 'test:sink',
            });
            expect(harness.store.slice<SchedulerState>(SLICE_NAME).get().one)
              .toMatchObject({ persistence: 'memory' });
            expect(harness.scheduler.has('one')).toBe(true);

            await vi.advanceTimersByTimeAsync(500);
            expect(harness.store.slice<SchedulerState>(SLICE_NAME).get().one).toBeUndefined();
            expect(harness.scheduler.has('one')).toBe(false);
          },
        );

        it(
          'scheduling the same id replaces the pending timer',
          async () => {
            vi.useFakeTimers();
            const harness = await setup();
            dataDir = harness.dataDir;
            const spy = vi.fn();
            registerSinkCommand(
              harness,
              'test:sink',
              spy,
            );

            harness.scheduler.scheduleOnce({
              id: 'one',
              delayMs: 1000,
              command: 'test:sink',
              args: { which: 'first' },
            });
            await vi.advanceTimersByTimeAsync(500);
            harness.scheduler.scheduleOnce({
              id: 'one',
              delayMs: 1000,
              command: 'test:sink',
              args: { which: 'second' },
            });

            // Old deadline (500ms remaining) — the first should NOT fire.
            await vi.advanceTimersByTimeAsync(500);
            expect(spy).not.toHaveBeenCalled();

            // New deadline (500ms more from the replace point).
            await vi.advanceTimersByTimeAsync(500);
            expect(spy).toHaveBeenCalledOnce();
            expect(spy).toHaveBeenCalledWith({ which: 'second' });
          },
        );
      },
    );

    describe(
      'cancel',
      () => {
        it(
          'stops a pending timer and removes its slice entry',
          async () => {
            vi.useFakeTimers();
            const harness = await setup();
            dataDir = harness.dataDir;
            const spy = vi.fn();
            registerSinkCommand(
              harness,
              'test:sink',
              spy,
            );

            harness.scheduler.scheduleOnce({
              id: 'one',
              delayMs: 1000,
              command: 'test:sink',
            });
            harness.scheduler.cancel('one');

            expect(harness.scheduler.has('one')).toBe(false);
            expect(harness.store.slice<SchedulerState>(SLICE_NAME).get().one).toBeUndefined();

            await vi.advanceTimersByTimeAsync(2000);
            expect(spy).not.toHaveBeenCalled();
          },
        );

        it(
          'is a no-op for unknown ids',
          async () => {
            const harness = await setup();
            dataDir = harness.dataDir;
            expect(() => harness.scheduler.cancel('ghost')).not.toThrow();
          },
        );
      },
    );

    describe(
      'scheduler:cancel command',
      () => {
        it(
          'cancels a timer by id when dispatched via commands.execute',
          async () => {
            vi.useFakeTimers();
            const harness = await setup();
            dataDir = harness.dataDir;
            const spy = vi.fn();
            registerSinkCommand(
              harness,
              'test:sink',
              spy,
            );

            harness.scheduler.scheduleOnce({
              id: 'one',
              delayMs: 1000,
              command: 'test:sink',
            });
            await harness.commands.execute({ 'scheduler:cancel': { id: 'one' } });

            await vi.advanceTimersByTimeAsync(2000);
            expect(spy).not.toHaveBeenCalled();
          },
        );
      },
    );

    describe(
      'persistence',
      () => {
        it(
          'memory entries are dropped on rehydrate',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const first = await setup();
            dataDir = first.dataDir;
            registerSinkCommand(
              first,
              'test:sink',
              () => undefined,
            );
            first.scheduler.scheduleOnce({
              id: 'mem',
              delayMs: 10_000,
              command: 'test:sink',
            });
            expect(first.store.slice<SchedulerState>(SLICE_NAME).get().mem).toBeDefined();
            await first.store.flush();

            const second = await setup({ dataDir: first.dataDir });
            const sinkSpy = vi.fn();
            registerSinkCommand(
              second,
              'test:sink',
              sinkSpy,
            );
            await second.store.rehydrate();
            vi.setSystemTime(BASE_TIME + 3_000);
            second.scheduler.rehydrate();

            expect(second.store.slice<SchedulerState>(SLICE_NAME).get().mem).toBeUndefined();
            expect(second.scheduler.has('mem')).toBe(false);
            await vi.advanceTimersByTimeAsync(20_000);
            expect(sinkSpy).not.toHaveBeenCalled();
          },
        );

        it(
          'persistent entries with future fireAt are re-armed on rehydrate',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const first = await setup();
            dataDir = first.dataDir;
            registerSinkCommand(
              first,
              'test:sink',
              () => undefined,
            );
            first.scheduler.scheduleOnce({
              id: 'pers',
              delayMs: 10_000,
              command: 'test:sink',
              args: { tag: 'restart-survivor' },
              persistence: 'persistent',
            });
            await first.store.flush();

            const second = await setup({ dataDir: first.dataDir });
            const sinkSpy = vi.fn();
            registerSinkCommand(
              second,
              'test:sink',
              sinkSpy,
            );
            await second.store.rehydrate();
            vi.setSystemTime(BASE_TIME + 3_000);
            second.scheduler.rehydrate();

            expect(second.scheduler.has('pers')).toBe(true);

            await vi.advanceTimersByTimeAsync(6_000);
            expect(sinkSpy).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(1_000);
            expect(sinkSpy).toHaveBeenCalledOnce();
            expect(sinkSpy).toHaveBeenCalledWith({ tag: 'restart-survivor' });
          },
        );

        it(
          'persistent entries that are due in more than 24.8 days fire when they are due after a restart',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const first = await setup();
            dataDir = first.dataDir;
            registerSinkCommand(
              first,
              'test:sink',
              () => undefined,
            );
            first.scheduler.scheduleOnce({
              id: 'far',
              delayMs: 40 * DAY_MS,
              command: 'test:sink',
              args: { tag: 'far' },
              persistence: 'persistent',
            });
            await first.store.flush();
            first.scheduler.stop();

            const second = await setup({ dataDir: first.dataDir });
            const sinkSpy = vi.fn();
            registerSinkCommand(
              second,
              'test:sink',
              sinkSpy,
            );
            await second.store.rehydrate();
            vi.setSystemTime(BASE_TIME + 5 * DAY_MS);
            second.scheduler.rehydrate();

            await vi.advanceTimersByTimeAsync(1_000);
            expect(sinkSpy).not.toHaveBeenCalled();
            await vi.advanceTimersByTimeAsync(35 * DAY_MS - 2_000);
            expect(sinkSpy).not.toHaveBeenCalled();
            await vi.advanceTimersByTimeAsync(1_000);
            expect(sinkSpy).toHaveBeenCalledExactlyOnceWith({ tag: 'far' });
          },
        );

        it(
          'persistent entries with past fireAt are dropped on rehydrate',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const first = await setup();
            dataDir = first.dataDir;
            registerSinkCommand(
              first,
              'test:sink',
              () => undefined,
            );
            first.scheduler.scheduleOnce({
              id: 'pers-missed',
              delayMs: 5_000,
              command: 'test:sink',
              persistence: 'persistent',
            });
            await first.store.flush();

            const second = await setup({ dataDir: first.dataDir });
            const sinkSpy = vi.fn();
            registerSinkCommand(
              second,
              'test:sink',
              sinkSpy,
            );
            await second.store.rehydrate();
            vi.setSystemTime(BASE_TIME + 3_600_000);
            second.scheduler.rehydrate();

            expect(second.scheduler.has('pers-missed')).toBe(false);
            expect(second.store.slice<SchedulerState>(SLICE_NAME).get()['pers-missed']).toBeUndefined();
            await vi.advanceTimersByTimeAsync(0);
            expect(sinkSpy).not.toHaveBeenCalled();
          },
        );

        it(
          'catchup entries with past fireAt fire immediately on rehydrate',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const first = await setup();
            dataDir = first.dataDir;
            registerSinkCommand(
              first,
              'test:sink',
              () => undefined,
            );
            first.scheduler.scheduleOnce({
              id: 'catchup-missed',
              delayMs: 5_000,
              command: 'test:sink',
              args: { tag: 'caught-up' },
              persistence: 'catchup',
            });
            await first.store.flush();

            const second = await setup({ dataDir: first.dataDir });
            const sinkSpy = vi.fn();
            registerSinkCommand(
              second,
              'test:sink',
              sinkSpy,
            );
            await second.store.rehydrate();
            vi.setSystemTime(BASE_TIME + 3_600_000);
            second.scheduler.rehydrate();

            await vi.advanceTimersByTimeAsync(0);
            expect(sinkSpy).toHaveBeenCalledOnce();
            expect(sinkSpy).toHaveBeenCalledWith({ tag: 'caught-up' });
            expect(second.store.slice<SchedulerState>(SLICE_NAME).get()['catchup-missed']).toBeUndefined();
          },
        );

        it(
          'catchup entries with future fireAt re-arm normally (no immediate fire)',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const first = await setup();
            dataDir = first.dataDir;
            registerSinkCommand(
              first,
              'test:sink',
              () => undefined,
            );
            first.scheduler.scheduleOnce({
              id: 'catchup-future',
              delayMs: 10_000,
              command: 'test:sink',
              persistence: 'catchup',
            });
            await first.store.flush();

            const second = await setup({ dataDir: first.dataDir });
            const sinkSpy = vi.fn();
            registerSinkCommand(
              second,
              'test:sink',
              sinkSpy,
            );
            await second.store.rehydrate();
            vi.setSystemTime(BASE_TIME + 2_000);
            second.scheduler.rehydrate();

            await vi.advanceTimersByTimeAsync(0);
            expect(sinkSpy).not.toHaveBeenCalled();
            await vi.advanceTimersByTimeAsync(8_000);
            expect(sinkSpy).toHaveBeenCalledOnce();
          },
        );
      },
    );

    describe(
      'fire failures',
      () => {
        it(
          'logs and continues when the scheduled command throws',
          async () => {
            vi.useFakeTimers();
            const harness = await setup();
            dataDir = harness.dataDir;
            registerSinkCommand(
              harness,
              'test:explode',
              () => {
                throw new Error('boom');
              },
            );

            harness.scheduler.scheduleOnce({
              id: 'one',
              delayMs: 100,
              command: 'test:explode',
            });

            await vi.advanceTimersByTimeAsync(100);
            await Promise.resolve();
            expect(harness.store.slice<SchedulerState>(SLICE_NAME).get().one).toBeUndefined();
          },
        );

        it(
          'logs and continues when the scheduled command is not registered',
          async () => {
            vi.useFakeTimers();
            const harness = await setup();
            dataDir = harness.dataDir;

            harness.scheduler.scheduleOnce({
              id: 'unknown-cmd',
              delayMs: 100,
              command: 'nope:not-registered',
            });

            await vi.advanceTimersByTimeAsync(100);
            await Promise.resolve();
            expect(harness.store.slice<SchedulerState>(SLICE_NAME).get()['unknown-cmd']).toBeUndefined();
          },
        );
      },
    );

    describe(
      'as one plugin sees it',
      () => {
        it(
          'keeps two plugins\' timers with one id apart',
          async () => {
            vi.useFakeTimers();
            const harness = await setup();
            dataDir = harness.dataDir;
            const fired = vi.fn();
            registerSinkCommand(
              harness,
              'sink:run',
              fired,
            );
            const queue = harness.pluginContextFor('queue').scheduler;
            const tickets = harness.pluginContextFor('tickets').scheduler;

            queue.scheduleOnce({
              id: 'reset',
              delayMs: 100,
              command: 'sink:run',
              args: { from: 'queue' },
            });
            tickets.scheduleOnce({
              id: 'reset',
              delayMs: 100,
              command: 'sink:run',
              args: { from: 'tickets' },
            });

            expect(Object.keys(harness.store.slice<SchedulerState>(SLICE_NAME).get())).toEqual([
              'queue:reset',
              'tickets:reset',
            ]);

            tickets.cancel('reset');
            expect(queue.has('reset')).toBe(true);
            expect(tickets.has('reset')).toBe(false);

            await vi.advanceTimersByTimeAsync(100);
            expect(fired.mock.calls).toEqual([[{ from: 'queue' }]]);
          },
        );

        it(
          'replaces the plugin\'s own timer with the same id',
          async () => {
            vi.useFakeTimers();
            const harness = await setup();
            dataDir = harness.dataDir;
            const fired = vi.fn();
            registerSinkCommand(
              harness,
              'sink:run',
              fired,
            );
            const queue = harness.pluginContextFor('queue').scheduler;

            queue.scheduleOnce({
              id: 'reset',
              delayMs: 100,
              command: 'sink:run',
              args: { attempt: 1 },
            });
            queue.scheduleOnce({
              id: 'reset',
              delayMs: 200,
              command: 'sink:run',
              args: { attempt: 2 },
            });

            await vi.advanceTimersByTimeAsync(200);
            expect(fired.mock.calls).toEqual([[{ attempt: 2 }]]);
          },
        );

        it(
          'is the timer scheduler:cancel and the whole scheduler know as <plugin>:<id>',
          async () => {
            vi.useFakeTimers();
            const harness = await setup();
            dataDir = harness.dataDir;
            const queue = harness.pluginContextFor('queue').scheduler;

            queue.scheduleOnce({
              id: 'reset',
              delayMs: 100,
              command: 'sink:run',
            });
            expect(harness.scheduler.has('queue:reset')).toBe(true);

            await harness.commands.execute({ 'scheduler:cancel': { id: 'queue:reset' } });
            expect(queue.has('reset')).toBe(false);
          },
        );
      },
    );
  },
);
