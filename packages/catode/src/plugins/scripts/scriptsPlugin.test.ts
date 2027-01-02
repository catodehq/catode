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
import { describeResource } from '@/core/resource';
import type { DeepReadonly } from '@/core/storage';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import {
  scriptsPlugin,
  scripts,
} from './scriptsPlugin';
import type {
  ScriptRunsState,
  ScriptsState,
} from './types';

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'test:sink': { args: Record<string, unknown> };
    'test:throw': { args: Record<string, unknown> };
    'test:tick': { args: { tag?: string } };
    'test:admin': { args: Record<string, unknown> };
  }
}

const setup = async (options?: { dataDir?: string }): Promise<{
  harness: TestHarness;
  manager: PluginManager;
}> => {
  const harness = options?.dataDir === undefined
    ? await createTestHarness({ prefix: 'catode-scripts-' })
    : await createTestHarness({
        prefix: 'catode-scripts-',
        dataDir: options.dataDir,
      });
  registerTestCommands(harness);
  const manager = new PluginManager(harness.managerContext);
  manager.register(scriptsPlugin);
  await manager.startAll();
  return {
    harness,
    manager,
  };
};

const registerTestCommands = (harness: TestHarness): {
  sinkSpy: ReturnType<typeof vi.fn>;
  tickSpy: ReturnType<typeof vi.fn>;
} => {
  const sinkSpy = vi.fn();
  const tickSpy = vi.fn();
  harness.commands.register({
    name: 'test:sink',
    description: 'test sink',
    schema: z.record(
      z.string(),
      z.unknown(),
    ),
    handler: sinkSpy,
  });
  harness.commands.register({
    name: 'test:throw',
    description: 'always throws',
    schema: z.record(
      z.string(),
      z.unknown(),
    ),
    handler: () => {
      throw new Error('boom');
    },
  });
  harness.commands.register({
    name: 'test:tick',
    description: 'spy tick',
    schema: z.object({ tag: z.string().optional() }),
    handler: tickSpy,
  });
  harness.commands.register({
    name: 'test:admin',
    description: 'admin-only test command (confused-deputy ceiling)',
    requiredRole: 'admin',
    schema: z.record(
      z.string(),
      z.unknown(),
    ),
    handler: vi.fn(),
  });
  return {
    sinkSpy,
    tickSpy,
  };
};

const getScripts = (harness: TestHarness): DeepReadonly<ScriptsState> =>
  harness.store.slice<ScriptsState>('scripts').get();

const getRuns = (harness: TestHarness): DeepReadonly<ScriptRunsState> =>
  harness.store.slice<ScriptRunsState>('script-runs').get();

const waitForRunToEnd = (
  harness: TestHarness,
  name: string,
): Promise<'completed' | 'stopped' | 'errored'> =>
  new Promise((resolve) => {
    const observer = (
      event: string,
      payload: unknown,
    ): void => {
      const matchesName = typeof payload === 'object'
        && payload !== null
        && (payload as { name?: unknown }).name === name;
      if (!matchesName) {
        return;
      }
      if (event === 'scripts:run-completed') {
        unsubscribe();
        resolve('completed');
      } else if (event === 'scripts:run-stopped') {
        unsubscribe();
        resolve('stopped');
      } else if (event === 'scripts:run-errored') {
        unsubscribe();
        resolve('errored');
      }
    };
    const unsubscribe = harness.bus.observe(observer);
  });

const BASE_TIME = 1_700_000_000_000;

describe(
  'ScriptsPlugin',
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
          'creates a script and adds it to the slice',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute({
              'scripts:create': {
                name: 'demo',
                steps: [{ 'test:sink': { v: 1 } }],
              },
            });
            expect(getScripts(harness).demo).toMatchObject({
              name: 'demo',
              steps: [{ 'test:sink': { v: 1 } }],
            });
          },
        );

        it(
          'refuses to create when one with the same name exists',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute({
              'scripts:create': {
                name: 'dup',
                steps: [{ 'test:sink': {} }],
              },
            });
            await expect(harness.commands.execute({
              'scripts:create': {
                name: 'dup',
                steps: [],
              },
            })).rejects.toThrow(/already exists/);
          },
        );

        it(
          'updates a script by name and merges the patch',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute({
              'scripts:create': {
                name: 'job',
                steps: [{ 'test:sink': { v: 1 } }],
                description: 'first',
              },
            });
            await harness.commands.execute({
              'scripts:update': {
                name: 'job',
                patch: {
                  steps: [{ 'test:sink': { v: 2 } }],
                },
              },
            });
            expect(getScripts(harness).job).toMatchObject({
              steps: [{ 'test:sink': { v: 2 } }],
              description: 'first',
            });

            await harness.commands.execute({
              'scripts:update': {
                name: 'job',
                patch: { description: null },
              },
            });
            expect(getScripts(harness).job).toEqual({
              name: 'job',
              steps: [{ 'test:sink': { v: 2 } }],
            });
          },
        );

        it(
          'deletes a script',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute({
              'scripts:create': {
                name: 'gone',
                steps: [],
              },
            });
            await harness.commands.execute({ 'scripts:delete': { name: 'gone' } });
            expect(getScripts(harness).gone).toBeUndefined();
          },
        );
      },
    );

    describe(
      'create-time validation',
      () => {
        it(
          'rejects a step referencing an unknown command',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await expect(harness.commands.execute({
              'scripts:create': {
                name: 'bad',
                steps: [{ 'nonexistent:command': {} }],
              },
            })).rejects.toThrow(/Unknown command/);
          },
        );

        it(
          'rejects wrong-typed args for a registered command',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await expect(harness.commands.execute({
              'scripts:create': {
                name: 'bad',
                steps: [{ 'test:tick': { tag: 123 } }],
              },
            })).rejects.toThrow();
          },
        );

        it(
          'rejects scripts:sleep with neither duration nor until',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await expect(harness.commands.execute({
              'scripts:create': {
                name: 'bad',
                steps: [{ 'scripts:sleep': {} }],
              },
            })).rejects.toThrow(/exactly one of `duration` or `until`/);
          },
        );

        it(
          'rejects scripts:sleep with both duration and until',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await expect(harness.commands.execute({
              'scripts:create': {
                name: 'bad',
                steps: [
                  {
                    'scripts:sleep': {
                      duration: '5s',
                      until: '5pm',
                    },
                  },
                ],
              },
            })).rejects.toThrow();
          },
        );

        it(
          'rejects scripts:parallel with empty branches',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await expect(harness.commands.execute({
              'scripts:create': {
                name: 'bad',
                steps: [{ 'scripts:parallel': { branches: [] } }],
              },
            })).rejects.toThrow();
          },
        );

        it(
          'recurses into parallel branches and catches nested errors',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await expect(harness.commands.execute({
              'scripts:create': {
                name: 'bad',
                steps: [
                  {
                    'scripts:parallel': {
                      branches: [
                        [{ 'test:sink': {} }],
                        [{ 'nonexistent:command': {} }],
                      ],
                    },
                  },
                ],
              },
            })).rejects.toThrow(/Unknown command/);
          },
        );

        it(
          'accepts a valid script with a parallel containing a sleep',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute({
              'scripts:create': {
                name: 'ok',
                steps: [
                  {
                    'scripts:parallel': {
                      branches: [
                        [{ 'scripts:sleep': { duration: '1s' } }],
                        [{ 'test:sink': {} }],
                      ],
                    },
                  },
                ],
              },
            });
            expect(getScripts(harness).ok).toBeDefined();
          },
        );
      },
    );

    describe(
      'execution',
      () => {
        it(
          'runs steps sequentially and records a success entry on completion',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            const sinkSpy = vi.fn();
            harness.commands.register({
              name: 'test:counter',
              description: 'spy',
              schema: z.record(
                z.string(),
                z.unknown(),
              ),
              handler: sinkSpy,
            });

            await harness.commands.execute({
              'scripts:create': {
                name: 'seq',
                steps: [
                  { 'test:counter': { i: 1 } },
                  { 'test:counter': { i: 2 } },
                  { 'test:counter': { i: 3 } },
                ],
              },
            });

            const done = waitForRunToEnd(
              harness,
              'seq',
            );
            await harness.commands.execute({ 'scripts:run': { name: 'seq' } });
            const outcome = await done;

            expect(outcome).toBe('completed');
            expect(sinkSpy).toHaveBeenCalledTimes(3);
            expect(sinkSpy.mock.calls.map(([args]) => (args as { i: number }).i)).toEqual([
              1,
              2,
              3,
            ]);
            const run = getRuns(harness).seq;
            expect(run?.status).toBe('success');
            expect(typeof run?.startedAt).toBe('number');
            expect(typeof run?.finishedAt).toBe('number');
            expect((run?.finishedAt ?? 0) >= (run?.startedAt ?? 0)).toBe(true);
          },
        );

        it(
          'runs steps whose commands return a value and keeps none of the values',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            const answered: string[] = [];
            harness.commands.register({
              name: 'test:answer',
              description: 'returns a value',
              schema: z.object({ tag: z.string() }),
              handler: async ({ tag }) => {
                await Promise.resolve();
                answered.push(tag);
                return { tag };
              },
            });

            await harness.commands.execute({
              'scripts:create': {
                name: 'answers',
                steps: [
                  { 'test:answer': { tag: 'first' } },
                  {
                    'scripts:parallel': {
                      branches: [
                        [{ 'test:answer': { tag: 'left' } }],
                        [{ 'test:answer': { tag: 'right' } }],
                      ],
                    },
                  },
                  { 'test:answer': { tag: 'last' } },
                ],
              },
            });

            const done = waitForRunToEnd(
              harness,
              'answers',
            );
            await expect(harness.commands.execute({ 'scripts:run': { name: 'answers' } })).resolves.toBeUndefined();

            expect(await done).toBe('completed');
            expect(answered).toEqual([
              'first',
              'left',
              'right',
              'last',
            ]);
            const run = getRuns(harness).answers;
            expect(run?.status).toBe('success');
            expect(Object.keys(run ?? {}).sort()).toEqual([
              'finishedAt',
              'name',
              'startedAt',
              'status',
            ]);
          },
        );

        it(
          'pauses for scripts:sleep duration before continuing',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            const order: string[] = [];
            harness.commands.register({
              name: 'test:mark',
              description: 'spy',
              schema: z.object({ tag: z.string() }),
              handler: ({ tag }) => {
                order.push(tag);
              },
            });

            await harness.commands.execute({
              'scripts:create': {
                name: 's',
                steps: [
                  { 'test:mark': { tag: 'before' } },
                  { 'scripts:sleep': { duration: '5s' } },
                  { 'test:mark': { tag: 'after' } },
                ],
              },
            });

            const done = waitForRunToEnd(
              harness,
              's',
            );
            await harness.commands.execute({ 'scripts:run': { name: 's' } });

            await Promise.resolve();
            await Promise.resolve();
            expect(order).toEqual(['before']);
            expect(getRuns(harness).s?.status).toBe('running');

            await vi.advanceTimersByTimeAsync(4_900);
            expect(order).toEqual(['before']);
            await vi.advanceTimersByTimeAsync(200);
            await done;
            expect(order).toEqual([
              'before',
              'after',
            ]);
            expect(getRuns(harness).s?.status).toBe('success');
          },
        );

        it(
          'pauses for a scripts:sleep of more than 24.8 days',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            const mark = vi.fn();
            harness.commands.register({
              name: 'test:mark',
              description: 'spy',
              schema: z.object({}),
              handler: mark,
            });

            await harness.commands.execute({
              'scripts:create': {
                name: 's',
                steps: [
                  { 'scripts:sleep': { duration: '30d' } },
                  { 'test:mark': {} },
                ],
              },
            });
            const done = waitForRunToEnd(
              harness,
              's',
            );
            await harness.commands.execute({ 'scripts:run': { name: 's' } });

            await vi.advanceTimersByTimeAsync(29 * 24 * 60 * 60 * 1000);
            expect(mark).not.toHaveBeenCalled();
            expect(getRuns(harness).s?.status).toBe('running');

            await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
            await done;
            expect(mark).toHaveBeenCalledOnce();
          },
        );

        it(
          'runs scripts:parallel branches concurrently',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            const order: string[] = [];
            harness.commands.register({
              name: 'test:mark',
              description: 'spy',
              schema: z.object({ tag: z.string() }),
              handler: ({ tag }) => {
                order.push(tag);
              },
            });

            await harness.commands.execute({
              'scripts:create': {
                name: 'p',
                steps: [
                  {
                    'scripts:parallel': {
                      branches: [
                        [
                          { 'scripts:sleep': { duration: '2s' } },
                          { 'test:mark': { tag: 'slow' } },
                        ],
                        [{ 'test:mark': { tag: 'fast' } }],
                      ],
                    },
                  },
                ],
              },
            });

            const done = waitForRunToEnd(
              harness,
              'p',
            );
            await harness.commands.execute({ 'scripts:run': { name: 'p' } });

            await Promise.resolve();
            await Promise.resolve();
            expect(order).toEqual(['fast']);

            await vi.advanceTimersByTimeAsync(2_100);
            await done;
            expect(order).toEqual([
              'fast',
              'slow',
            ]);
          },
        );

        it(
          'rejects concurrent runs of the same script',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute({
              'scripts:create': {
                name: 'long',
                steps: [{ 'scripts:sleep': { duration: '1h' } }],
              },
            });
            await harness.commands.execute({ 'scripts:run': { name: 'long' } });
            await expect(harness.commands.execute({ 'scripts:run': { name: 'long' } }))
              .rejects.toThrow(/already running/);
            await harness.commands.execute({ 'scripts:stop': { name: 'long' } });
          },
        );

        it(
          'rejects update / delete while running',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute({
              'scripts:create': {
                name: 'busy',
                steps: [{ 'scripts:sleep': { duration: '1h' } }],
              },
            });
            await harness.commands.execute({ 'scripts:run': { name: 'busy' } });

            await expect(harness.commands.execute({
              'scripts:update': {
                name: 'busy',
                patch: { steps: [] },
              },
            })).rejects.toThrow(/currently running/);
            await expect(harness.commands.execute({ 'scripts:delete': { name: 'busy' } }))
              .rejects.toThrow(/currently running/);

            await harness.commands.execute({ 'scripts:stop': { name: 'busy' } });
          },
        );

        it(
          'scripts:stop aborts a running script and records a stopped entry',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute({
              'scripts:create': {
                name: 'wait',
                steps: [{ 'scripts:sleep': { duration: '1h' } }],
              },
            });
            const done = waitForRunToEnd(
              harness,
              'wait',
            );
            await harness.commands.execute({ 'scripts:run': { name: 'wait' } });
            expect(getRuns(harness).wait?.status).toBe('running');

            await harness.commands.execute({ 'scripts:stop': { name: 'wait' } });
            const outcome = await done;
            expect(outcome).toBe('stopped');
            const run = getRuns(harness).wait;
            expect(run?.status).toBe('stopped');
            expect(typeof run?.startedAt).toBe('number');
            expect(typeof run?.finishedAt).toBe('number');
          },
        );

        it(
          'sets error state when a step throws and stepIndex is correct',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute({
              'scripts:create': {
                name: 'oops',
                steps: [
                  { 'test:sink': {} },
                  { 'test:throw': {} },
                  { 'test:sink': {} },
                ],
              },
            });
            const done = waitForRunToEnd(
              harness,
              'oops',
            );
            await harness.commands.execute({ 'scripts:run': { name: 'oops' } });
            const outcome = await done;
            expect(outcome).toBe('errored');
            const run = getRuns(harness).oops;
            expect(run?.status).toBe('error');
            expect(run?.error?.stepIndex).toBe(1);
            expect(run?.error?.message).toMatch(/boom/);
          },
        );

        it(
          'can re-run an errored script; error entry is replaced',
          async () => {
            const { harness } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute({
              'scripts:create': {
                name: 'flaky',
                steps: [{ 'test:throw': {} }],
              },
            });
            const firstDone = waitForRunToEnd(
              harness,
              'flaky',
            );
            await harness.commands.execute({ 'scripts:run': { name: 'flaky' } });
            await firstDone;
            expect(getRuns(harness).flaky?.status).toBe('error');

            await harness.commands.execute({
              'scripts:update': {
                name: 'flaky',
                patch: { steps: [{ 'test:sink': {} }] },
              },
            });
            const secondDone = waitForRunToEnd(
              harness,
              'flaky',
            );
            await harness.commands.execute({ 'scripts:run': { name: 'flaky' } });
            const outcome = await secondDone;
            expect(outcome).toBe('completed');
            const run = getRuns(harness).flaky;
            expect(run?.status).toBe('success');
            expect(run?.error).toBeUndefined();
          },
        );
      },
    );

    describe(
      'rehydrate',
      () => {
        const restart = async (firstDataDir: string): Promise<{ harness: TestHarness;
          manager: PluginManager; }> => {
          const harness = await createTestHarness({
            prefix: 'catode-scripts-',
            dataDir: firstDataDir,
          });
          registerTestCommands(harness);
          const manager = new PluginManager(harness.managerContext);
          manager.register(scriptsPlugin);
          await manager.setupAll();
          await harness.store.rehydrate();
          harness.scheduler.rehydrate();
          await manager.startAll();
          return {
            harness,
            manager,
          };
        };

        it(
          'rehydrates the scripts slice and starts with an empty runs slice',
          async () => {
            const first = await setup();
            dataDir = first.harness.dataDir;
            await first.harness.commands.execute({
              'scripts:create': {
                name: 'survivor',
                steps: [{ 'test:sink': { v: 1 } }],
                description: 'persists',
              },
            });
            await first.harness.store.flush();
            await first.manager.stopAll();
            first.harness.scheduler.stop();

            const second = await restart(first.harness.dataDir);
            expect(getScripts(second.harness).survivor).toMatchObject({
              steps: [{ 'test:sink': { v: 1 } }],
              description: 'persists',
            });
            expect(getRuns(second.harness)).toEqual({});
          },
        );
      },
    );

    describe(
      'shutdown',
      () => {
        it(
          'aborts running scripts during manager.stopAll',
          async () => {
            vi.useFakeTimers({ now: BASE_TIME });
            const {
              harness,
              manager,
            } = await setup();
            dataDir = harness.dataDir;
            await harness.commands.execute({
              'scripts:create': {
                name: 'long',
                steps: [{ 'scripts:sleep': { duration: '1h' } }],
              },
            });
            const done = waitForRunToEnd(
              harness,
              'long',
            );
            await harness.commands.execute({ 'scripts:run': { name: 'long' } });
            expect(getRuns(harness).long?.status).toBe('running');

            await manager.stopAll();
            const outcome = await done;
            expect(outcome).toBe('stopped');
          },
        );
      },
    );
  },
);

describe(
  'scripts confused-deputy ceiling',
  () => {
    it(
      'rejects creating a script whose step requires a higher role than scripts allow',
      async () => {
        const {
          harness,
          manager,
        } = await setup();
        try {
          await expect(harness.commands.execute({
            'scripts:create': {
              name: 'escalate',
              steps: [{ 'test:admin': {} }],
            },
          })).rejects.toThrow(/ceiling|admin-only/);
          // Not stored.
          expect(getScripts(harness).escalate).toBeUndefined();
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

    it(
      'rejects an admin command nested inside a scripts:parallel branch',
      async () => {
        const {
          harness,
          manager,
        } = await setup();
        try {
          await expect(harness.commands.execute({
            'scripts:create': {
              name: 'nested',
              steps: [
                {
                  'scripts:parallel': {
                    branches: [[{ 'test:admin': {} }]],
                  },
                },
              ],
            },
          })).rejects.toThrow(/ceiling|admin-only/);
          expect(getScripts(harness).nested).toBeUndefined();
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

    it(
      'describes a page with the actions run and stop and a form of name, description and steps',
      async () => {
        const {
          harness,
          manager,
        } = await setup();
        try {
          const described = describeResource(
            scripts.resource,
            'scripts',
            {
              command: (name) => harness.commands.getDefinition(name),
              query: (name) => harness.queries.getDefinition(name),
            },
          );

          expect(described).toMatchObject({
            kind: 'collection',
            page: {
              label: 'Scripts',
              noun: 'script',
              text: 'description',
            },
          });
          const collection = described.kind === 'collection' ? described : undefined;
          expect(collection?.actions.map((action) => action.name)).toEqual([
            'run',
            'stop',
          ]);
          const fields = collection?.create?.schema as {
            properties: Record<string, Record<string, unknown>>;
            required: string[];
          };
          expect(Object.keys(fields.properties)).toEqual([
            'name',
            'description',
            'steps',
          ]);
          expect(fields.required).toEqual([
            'name',
            'steps',
          ]);
          expect(fields.properties.steps).toMatchObject({
            title: 'Steps',
            type: 'array',
          });
        } finally {
          await manager.stopAll();
          await removeTestDataDir(harness.dataDir);
        }
      },
    );
  },
);
