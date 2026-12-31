import { rm } from 'node:fs/promises';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { z } from 'zod';
import { PluginManager } from '@/core/plugin';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { cronPlugin } from './cronPlugin';
import type {
  CronRunsState,
  CronsState,
} from './types';

const setup = async (options?: { dataDir?: string }): Promise<{
  harness: TestHarness;
  manager: PluginManager;
}> => {
  const harness = options?.dataDir === undefined
    ? await createTestHarness({ prefix: 'catode-cron-' })
    : await createTestHarness({
        prefix: 'catode-cron-',
        dataDir: options.dataDir,
      });
  const manager = new PluginManager(harness.managerContext);
  manager.register(cronPlugin);
  await manager.startAll();
  return {
    harness,
    manager,
  };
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

const setupWithSink = async (): ReturnType<typeof setup> => {
  const started = await setup();
  registerSinkCommand(
    started.harness,
    'test:sink',
    () => {},
  );
  return started;
};

const getCrons = (harness: TestHarness): CronsState =>
  harness.store.slice<CronsState>('cron').get();

// Aligned to a clean minute boundary so `* * * * *` fires exactly 60s later under fake timers.
const BASE_TIME = 1_700_000_040_000;

describe(
  'CronPlugin',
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
      'CRUD',
      () => {
        it(
          'creates a cron and adds it to the slice',
          async () => {
            const { harness } = await setupWithSink();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'cron:create': {
                name: 'every-min',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
                enabled: true,
              },
            });

            expect(getCrons(harness)['every-min']).toMatchObject({
              schedule: '* * * * *',
              enabled: true,
            });
          },
        );

        it(
          'refuses a command that does not exist, naming it under `command`',
          async () => {
            const { harness } = await setupWithSink();
            dataDir = harness.dataDir;

            const error: unknown = await harness.commands.execute({
              'cron:create': {
                name: 'typo',
                schedule: '* * * * *',
                command: { 'test:snik': {} },
              },
            }).catch((caught: unknown) => caught);

            expect(error).toMatchObject({
              name: 'CronCommandInvalidError',
              message: expect.stringContaining('command.test:snik: Unknown command') as unknown,
              cause: {
                issues: [
                  {
                    path: [
                      'command',
                      'test:snik',
                    ],
                  },
                ],
              },
            });
            expect(getCrons(harness).typo).toBeUndefined();
          },
        );

        it(
          'refuses args the stored command would reject',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            harness.commands.register({
              name: 'test:strict',
              schema: z.object({ level: z.number() }),
              handler: () => undefined,
            });

            await expect(harness.commands.execute({
              'cron:create': {
                name: 'bad-args',
                schedule: '* * * * *',
                command: { 'test:strict': { level: 'high' } },
              },
            })).rejects.toMatchObject({
              name: 'CronCommandInvalidError',
              cause: {
                issues: [
                  {
                    path: [
                      'command',
                      'test:strict',
                      'level',
                    ],
                  },
                ],
              },
            });
          },
        );

        it(
          'refuses an update that sets a command that does not exist',
          async () => {
            const { harness } = await setupWithSink();
            dataDir = harness.dataDir;
            await harness.commands.execute({
              'cron:create': {
                name: 'keep',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
              },
            });

            await expect(harness.commands.execute({
              'cron:update': {
                name: 'keep',
                patch: { command: { 'test:snik': {} } },
              },
            })).rejects.toMatchObject({ name: 'CronCommandInvalidError' });
            expect(getCrons(harness).keep?.command).toEqual({ 'test:sink': {} });
          },
        );

        it(
          'refuses to create when one with the same name exists',
          async () => {
            const { harness } = await setupWithSink();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'cron:create': {
                name: 'dup',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
                enabled: true,
              },
            });
            await expect(harness.commands.execute({
              'cron:create': {
                name: 'dup',
                schedule: '0 * * * *',
                command: { 'test:sink': {} },
                enabled: true,
              },
            })).rejects.toThrow(/already exists/);
          },
        );

        it(
          'rejects an invalid schedule at create time',
          async () => {
            const { harness } = await setupWithSink();
            dataDir = harness.dataDir;

            await expect(harness.commands.execute({
              'cron:create': {
                name: 'bad',
                schedule: 'not a cron',
                command: { 'test:sink': {} },
                enabled: true,
              },
            })).rejects.toThrow();
          },
        );

        it(
          'updates a cron by name and merges the patch',
          async () => {
            const { harness } = await setupWithSink();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'cron:create': {
                name: 'job',
                schedule: '* * * * *',
                command: { 'test:sink': { v: 1 } },
                enabled: true,
              },
            });
            await harness.commands.execute({
              'cron:update': {
                name: 'job',
                patch: { schedule: '0 * * * *' },
              },
            });

            expect(getCrons(harness).job).toMatchObject({
              schedule: '0 * * * *',
              command: { 'test:sink': { v: 1 } },
              enabled: true,
            });
          },
        );

        it(
          'leaves a disabled cron disabled when the patch does not name enabled',
          async () => {
            const { harness } = await setupWithSink();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'cron:create': {
                name: 'job',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
                enabled: false,
              },
            });
            await harness.commands.execute({
              'cron:update': {
                name: 'job',
                patch: { description: 'nightly' },
              },
            });

            expect(getCrons(harness).job).toMatchObject({
              enabled: false,
              description: 'nightly',
            });
          },
        );

        it(
          'removes a field the patch sets to null',
          async () => {
            const { harness } = await setupWithSink();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'cron:create': {
                name: 'job',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
                enabled: false,
                description: 'nightly',
              },
            });
            await harness.commands.execute({
              'cron:update': {
                name: 'job',
                patch: {
                  description: null,
                  enabled: null,
                },
              },
            });

            expect(getCrons(harness).job).toEqual({
              name: 'job',
              schedule: '* * * * *',
              command: { 'test:sink': {} },
              enabled: true,
            });
          },
        );

        it(
          'refuses null for a field a cron requires',
          async () => {
            const { harness } = await setupWithSink();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'cron:create': {
                name: 'job',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
              },
            });
            await expect(harness.commands.execute({
              'cron:update': {
                name: 'job',
                patch: { schedule: null },
              },
            })).rejects.toMatchObject({ name: 'InvalidCommandArgsError' });
          },
        );

        it(
          'deletes a cron',
          async () => {
            const { harness } = await setupWithSink();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'cron:create': {
                name: 'gone',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
                enabled: true,
              },
            });
            await harness.commands.execute({ 'cron:delete': { name: 'gone' } });
            expect(getCrons(harness).gone).toBeUndefined();
          },
        );

        it(
          'enable / disable toggle the flag (no-op when already in target state)',
          async () => {
            const { harness } = await setupWithSink();
            dataDir = harness.dataDir;

            await harness.commands.execute({
              'cron:create': {
                name: 'toggle',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
                enabled: true,
              },
            });
            await harness.commands.execute({ 'cron:disable': { name: 'toggle' } });
            expect(getCrons(harness).toggle?.enabled).toBe(false);
            await harness.commands.execute({ 'cron:disable': { name: 'toggle' } });
            expect(getCrons(harness).toggle?.enabled).toBe(false);
            await harness.commands.execute({ 'cron:enable': { name: 'toggle' } });
            expect(getCrons(harness).toggle?.enabled).toBe(true);
          },
        );
      },
    );

    describe(
      'scheduling',
      () => {
        it(
          'fires the configured command at the next scheduled tick',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            const sinkSpy = vi.fn();
            registerSinkCommand(
              harness,
              'test:sink',
              sinkSpy,
            );

            await harness.commands.execute({
              'cron:create': {
                name: 'every-min',
                schedule: '* * * * *',
                command: { 'test:sink': { tag: 'tick' } },
                enabled: true,
              },
            });

            await vi.advanceTimersByTimeAsync(59_000);
            expect(sinkSpy).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(2_000);
            expect(sinkSpy).toHaveBeenCalledWith({ tag: 'tick' });

            sinkSpy.mockReset();
            await vi.advanceTimersByTimeAsync(60_000);
            expect(sinkSpy).toHaveBeenCalledOnce();
          },
        );

        it(
          'fires a yearly cron once in a year and not when it is created',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            const sinkSpy = vi.fn();
            registerSinkCommand(
              harness,
              'test:sink',
              sinkSpy,
            );

            await harness.commands.execute({
              'cron:create': {
                name: 'yearly',
                schedule: '0 3 1 6 *',
                command: { 'test:sink': {} },
              },
            });
            await vi.advanceTimersByTimeAsync(1_000);
            expect(sinkSpy).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(365 * 24 * 60 * 60 * 1000);
            expect(sinkSpy).toHaveBeenCalledOnce();
            expect(harness.scheduler.has('cron:yearly')).toBe(true);
          },
        );

        it(
          'does not fire while disabled; re-arming on enable',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            const sinkSpy = vi.fn();
            registerSinkCommand(
              harness,
              'test:sink',
              sinkSpy,
            );

            await harness.commands.execute({
              'cron:create': {
                name: 'job',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
                enabled: false,
              },
            });

            await vi.advanceTimersByTimeAsync(120_000);
            expect(sinkSpy).not.toHaveBeenCalled();

            await harness.commands.execute({ 'cron:enable': { name: 'job' } });
            await vi.advanceTimersByTimeAsync(120_000);
            expect(sinkSpy).toHaveBeenCalled();
          },
        );

        it(
          'cancels the pending fire when the cron is deleted',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            const sinkSpy = vi.fn();
            registerSinkCommand(
              harness,
              'test:sink',
              sinkSpy,
            );

            await harness.commands.execute({
              'cron:create': {
                name: 'temp',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
                enabled: true,
              },
            });
            await harness.commands.execute({ 'cron:delete': { name: 'temp' } });
            await vi.advanceTimersByTimeAsync(120_000);
            expect(sinkSpy).not.toHaveBeenCalled();
          },
        );

        it(
          'updating the schedule re-arms with the new cadence',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            const sinkSpy = vi.fn();
            registerSinkCommand(
              harness,
              'test:sink',
              sinkSpy,
            );

            await harness.commands.execute({
              'cron:create': {
                name: 'job',
                schedule: '0 * * * *',
                command: { 'test:sink': {} },
                enabled: true,
              },
            });
            await vi.advanceTimersByTimeAsync(60_000);
            expect(sinkSpy).not.toHaveBeenCalled();

            await harness.commands.execute({
              'cron:update': {
                name: 'job',
                patch: { schedule: '* * * * *' },
              },
            });
            await vi.advanceTimersByTimeAsync(61_000);
            expect(sinkSpy).toHaveBeenCalled();
          },
        );

        it(
          'logs and continues when the configured command throws',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            const sinkSpy = vi.fn(() => {
              throw new Error('boom');
            });
            registerSinkCommand(
              harness,
              'test:explode',
              sinkSpy,
            );

            await harness.commands.execute({
              'cron:create': {
                name: 'job',
                schedule: '* * * * *',
                command: { 'test:explode': {} },
                enabled: true,
              },
            });

            await vi.advanceTimersByTimeAsync(61_000);
            expect(sinkSpy).toHaveBeenCalledOnce();

            await vi.advanceTimersByTimeAsync(60_000);
            expect(sinkSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
          },
        );
      },
    );

    describe(
      'cron-runs slice',
      () => {
        const getRuns = (harness: TestHarness): Record<string, {
          name: string;
          status: 'success' | 'error';
          startedAt: number;
          finishedAt: number;
          error?: { message: string };
        }> => harness.store.slice('cron-runs').get() as Record<string, {
          name: string;
          status: 'success' | 'error';
          startedAt: number;
          finishedAt: number;
          error?: { message: string };
        }>;

        it(
          'records a success entry after a successful fire',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            registerSinkCommand(
              harness,
              'test:sink',
              vi.fn(),
            );

            await harness.commands.execute({
              'cron:create': {
                name: 'ok',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
                enabled: true,
              },
            });

            expect(getRuns(harness).ok).toBeUndefined();

            await vi.advanceTimersByTimeAsync(61_000);

            const run = getRuns(harness).ok;
            expect(run?.status).toBe('success');
            expect(typeof run?.startedAt).toBe('number');
            expect(typeof run?.finishedAt).toBe('number');
            expect(run?.error).toBeUndefined();
          },
        );

        it(
          'records an error entry with the thrown message when the command fails',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            registerSinkCommand(
              harness,
              'test:explode',
              vi.fn(() => {
                throw new Error('boom');
              }),
            );

            await harness.commands.execute({
              'cron:create': {
                name: 'sad',
                schedule: '* * * * *',
                command: { 'test:explode': {} },
                enabled: true,
              },
            });

            await vi.advanceTimersByTimeAsync(61_000);

            const run = getRuns(harness).sad;
            expect(run?.status).toBe('error');
            expect(run?.error?.message).toBe('boom');
          },
        );

        it(
          'replaces the prior entry on each fire (success then error then success)',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            let shouldThrow = false;
            registerSinkCommand(
              harness,
              'test:flip',
              vi.fn(() => {
                if (shouldThrow) {
                  throw new Error('nope');
                }
              }),
            );

            await harness.commands.execute({
              'cron:create': {
                name: 'flip',
                schedule: '* * * * *',
                command: { 'test:flip': {} },
                enabled: true,
              },
            });

            await vi.advanceTimersByTimeAsync(61_000);
            expect(getRuns(harness).flip?.status).toBe('success');

            shouldThrow = true;
            await vi.advanceTimersByTimeAsync(60_000);
            expect(getRuns(harness).flip?.status).toBe('error');
            expect(getRuns(harness).flip?.error?.message).toBe('nope');

            shouldThrow = false;
            await vi.advanceTimersByTimeAsync(60_000);
            const final = getRuns(harness).flip;
            expect(final?.status).toBe('success');
            expect(final?.error).toBeUndefined();
          },
        );

        it(
          'drops the cron-runs entry when the cron is deleted',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            registerSinkCommand(
              harness,
              'test:sink',
              vi.fn(),
            );

            await harness.commands.execute({
              'cron:create': {
                name: 'temp',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
                enabled: true,
              },
            });
            await vi.advanceTimersByTimeAsync(61_000);
            expect(getRuns(harness).temp).toBeDefined();

            await harness.commands.execute({ 'cron:delete': { name: 'temp' } });
            expect(getRuns(harness).temp).toBeUndefined();
          },
        );
      },
    );

    describe(
      'startup rehydrate',
      () => {
        const restart = async (firstDataDir: string): Promise<TestHarness> => {
          const harness = await createTestHarness({
            prefix: 'catode-cron-',
            dataDir: firstDataDir,
          });
          const manager = new PluginManager(harness.managerContext);
          manager.register(cronPlugin);
          await manager.setupAll();
          await harness.store.rehydrate();
          harness.scheduler.rehydrate();
          await manager.startAll();
          return harness;
        };

        it(
          're-arms enabled crons after restart',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const first = await setupWithSink();
            dataDir = first.harness.dataDir;
            await first.harness.commands.execute({
              'cron:create': {
                name: 'survivor',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
                enabled: true,
              },
            });
            await first.harness.store.flush();
            await first.manager.stopAll();
            first.harness.scheduler.stop();

            const second = await restart(first.harness.dataDir);
            const sinkSpy = vi.fn();
            registerSinkCommand(
              second,
              'test:sink',
              sinkSpy,
            );
            await vi.advanceTimersByTimeAsync(61_000);
            expect(sinkSpy).toHaveBeenCalled();
          },
        );

        it(
          'records an error when a stored command no longer exists',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const first = await setupWithSink();
            dataDir = first.harness.dataDir;
            await first.harness.commands.execute({
              'cron:create': {
                name: 'orphan',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
                enabled: true,
              },
            });
            await first.harness.store.flush();
            await first.manager.stopAll();
            first.harness.scheduler.stop();

            const second = await restart(first.harness.dataDir);
            await vi.advanceTimersByTimeAsync(61_000);

            const run = second.store.slice<CronRunsState>('cron-runs').get().orphan;
            expect(run?.status).toBe('error');
            expect(run?.error?.message).toMatch(/Unknown command/);
          },
        );

        it(
          'still lets a cron whose command no longer exists be changed, as long as the command is not touched',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const first = await setupWithSink();
            dataDir = first.harness.dataDir;
            await first.harness.commands.execute({
              'cron:create': {
                name: 'orphan',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
              },
            });
            await first.harness.store.flush();
            await first.manager.stopAll();
            first.harness.scheduler.stop();

            const second = await restart(first.harness.dataDir);
            await second.commands.execute({
              'cron:update': {
                name: 'orphan',
                patch: { enabled: false },
              },
            });
            expect(getCrons(second).orphan?.enabled).toBe(false);
          },
        );

        it(
          'does not arm a disabled cron on restart',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const first = await setupWithSink();
            dataDir = first.harness.dataDir;
            await first.harness.commands.execute({
              'cron:create': {
                name: 'idle',
                schedule: '* * * * *',
                command: { 'test:sink': {} },
                enabled: false,
              },
            });
            await first.harness.store.flush();
            await first.manager.stopAll();
            first.harness.scheduler.stop();

            const second = await restart(first.harness.dataDir);
            const sinkSpy = vi.fn();
            registerSinkCommand(
              second,
              'test:sink',
              sinkSpy,
            );
            await vi.advanceTimersByTimeAsync(120_000);
            expect(sinkSpy).not.toHaveBeenCalled();
          },
        );
      },
    );
  },
);

describe(
  'cron confused-deputy ceiling',
  () => {
    it(
      'rejects creating a cron whose command requires a higher role than cron allows',
      async () => {
        const {
          harness,
          manager,
        } = await setup();
        harness.commands.register({
          name: 'test:admin',
          description: 'admin-only test command',
          requiredRole: 'admin',
          schema: z.record(
            z.string(),
            z.unknown(),
          ),
          handler: vi.fn(),
        });
        try {
          await expect(harness.commands.execute({
            'cron:create': {
              name: 'escalate',
              schedule: '* * * * *',
              command: { 'test:admin': {} },
              enabled: true,
            },
          })).rejects.toThrow(/ceiling|admin-only/);
          expect(getCrons(harness).escalate).toBeUndefined();
        } finally {
          await manager.stopAll();
          await rm(
            harness.dataDir,
            {
              recursive: true,
              force: true,
            },
          );
        }
      },
    );
  },
);
