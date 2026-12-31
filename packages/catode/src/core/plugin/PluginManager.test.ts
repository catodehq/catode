import { join } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { z } from 'zod';
import type { HttpServer } from '@/core/http';
import type { Logger } from '@/core/logger';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';
import { createError } from '@/lib/errors';
import { fakeLogger } from '@/test-fixtures/fakeLogger';
import { PluginManager } from './PluginManager';
import type {
  Plugin,
  PluginContext,
} from './types';

describe(
  'PluginManager',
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
      'registers a plugin',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register({ name: 'a' });
        expect(() => manager.register({ name: 'a' })).toThrow(/already registered/);
      },
    );

    it.each([
      'my/plugin',
      'acme:menu',
      '-acme',
      '',
    ])(
      'refuses the plugin name %j',
      async (name) => {
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        expect(() => manager.register({ name })).toThrow(/invalid/);
      },
    );

    it(
      'runs onRegister for all plugins before any onStart',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        const order: string[] = [];
        const make = (name: string): Plugin => ({
          name,
          onRegister: () => {
            order.push(`${name}:register`);
          },
          onStart: () => {
            order.push(`${name}:start`);
          },
        });
        const manager = new PluginManager(harness.managerContext);
        manager.register(make('a'));
        manager.register(make('b'));
        await manager.startAll();
        expect(order).toEqual([
          'a:register',
          'b:register',
          'a:start',
          'b:start',
        ]);
      },
    );

    it(
      'runs onStop in reverse order, only for started plugins',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        const order: string[] = [];
        const make = (name: string): Plugin => ({
          name,
          onStart: () => {
            order.push(`${name}:start`);
          },
          onStop: () => {
            order.push(`${name}:stop`);
          },
        });
        const manager = new PluginManager(harness.managerContext);
        manager.register(make('a'));
        manager.register(make('b'));
        manager.register(make('c'));
        await manager.startAll();
        await manager.stopAll();
        expect(order).toEqual([
          'a:start',
          'b:start',
          'c:start',
          'c:stop',
          'b:stop',
          'a:stop',
        ]);
      },
    );

    it(
      'awaits async lifecycle hooks',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        const order: string[] = [];
        const manager = new PluginManager(harness.managerContext);
        manager.register({
          name: 'slow',
          onStart: async () => {
            await new Promise((resolve) => setTimeout(
              resolve,
              10,
            ));
            order.push('slow:start');
          },
        });
        manager.register({
          name: 'fast',
          onStart: () => {
            order.push('fast:start');
          },
        });
        await manager.startAll();
        expect(order).toEqual([
          'slow:start',
          'fast:start',
        ]);
      },
    );

    it(
      'passes a per-plugin logger with plugin binding',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        let captured: Logger | undefined;
        const manager = new PluginManager(harness.managerContext);
        manager.register({
          name: 'lock',
          onStart: (context) => {
            captured = context.logger;
          },
        });
        await manager.startAll();
        expect(captured?.bindings()).toEqual({ plugin: 'lock' });
      },
    );

    it(
      'errors in onStop are logged but do not abort shutdown',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        const loggerSpy = vi.spyOn(
          harness.logger,
          'error',
        );
        const manager = new PluginManager(harness.managerContext);
        const stopOrder: string[] = [];
        manager.register({
          name: 'a',
          onStart: () => undefined,
          onStop: () => {
            stopOrder.push('a');
          },
        });
        manager.register({
          name: 'b',
          onStart: () => undefined,
          onStop: () => {
            stopOrder.push('b');
            throw new Error('boom');
          },
        });
        await manager.startAll();
        await manager.stopAll();
        expect(stopOrder).toEqual([
          'b',
          'a',
        ]);
        expect(loggerSpy).toHaveBeenCalled();
      },
    );

    it(
      'plugins can register slices in onRegister and read them in onStart',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        let observedAtStart: { count: number } | undefined;
        const manager = new PluginManager(harness.managerContext);
        manager.register({
          name: 'counter',
          onRegister: (context) => {
            context.store.register<{ count: number }>({
              name: 'counter',
              initialState: { count: 0 },
              reducer: (state) => state,
            });
          },
          onStart: (context) => {
            observedAtStart = context.store.slice<{ count: number }>('counter').get();
          },
        });
        await manager.startAll();
        expect(observedAtStart).toEqual({ count: 0 });
      },
    );

    it(
      'a query may read a slice of a plugin that registers after it',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register({
          name: 'asker',
          onRegister: (context) => {
            context.queries.register({
              name: 'asker:count',
              slices: ['counter'],
              schema: z.object({}),
              select: ({ counter }: { counter: { count: number } }) => counter.count,
            });
          },
        });
        manager.register({
          name: 'counter',
          onRegister: (context) => {
            context.store.register<{ count: number }>({
              name: 'counter',
              initialState: { count: 7 },
              reducer: (state) => state,
            });
          },
        });
        await manager.setupAll();
        const name: string = 'asker:count';
        expect(harness.queries.read(name)).toBe(7);
      },
    );

    it(
      'setupAll fails when a query reads a slice no plugin registered',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        const started = vi.fn();
        const manager = new PluginManager(harness.managerContext);
        manager.register({
          name: 'asker',
          onRegister: (context) => {
            context.queries.register({
              name: 'asker:count',
              slices: ['counter'],
              schema: z.object({}),
              select: () => 0,
            });
          },
          onStart: started,
        });
        await expect(manager.startAll()).rejects.toMatchObject({
          name: 'QuerySliceMissingError',
          metadata: {
            query: 'asker:count',
            missing: ['counter'],
          },
        });
        expect(started).not.toHaveBeenCalled();
      },
    );

    it(
      'setupAll runs onRegister so rehydrate can populate persistent slices before onStart',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        let observedAtStart: { count: number } | undefined;
        const manager = new PluginManager(harness.managerContext);
        manager.register({
          name: 'persisted',
          onRegister: (context) => {
            context.store.register<{ count: number }>({
              name: 'persisted',
              initialState: { count: 0 },
              persistent: true,
              stateSchema: z.object({ count: z.number() }),
              reducer: (state) => state,
            });
          },
          onStart: (context) => {
            observedAtStart = context.store.slice<{ count: number }>('persisted').get();
          },
        });

        await manager.setupAll();
        const {
          writeFile,
          mkdir,
        } = await import('node:fs/promises');
        await mkdir(
          join(
            harness.dataDir,
            'state',
          ),
          { recursive: true },
        );
        await writeFile(
          join(
            harness.dataDir,
            'state',
            'persisted.json',
          ),
          JSON.stringify({ count: 99 }),
        );
        await harness.store.rehydrate();
        await manager.startAll();

        expect(observedAtStart).toEqual({ count: 99 });
      },
    );

    it(
      'setupAll is idempotent',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        const onRegister = vi.fn();
        const manager = new PluginManager(harness.managerContext);
        manager.register({
          name: 'idempotent',
          onRegister,
        });
        await manager.setupAll();
        await manager.setupAll();
        await manager.startAll();
        expect(onRegister).toHaveBeenCalledOnce();
      },
    );

    describe(
      'onCleanup',
      () => {
        it(
          'runs cleanups in reverse registration order before plugin.onStop',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const order: string[] = [];
            const manager = new PluginManager(harness.managerContext);
            manager.register({
              name: 'p',
              onRegister: (context) => {
                context.onCleanup(() => void order.push('cleanup:1'));
                context.onCleanup(() => void order.push('cleanup:2'));
              },
              onStart: (context) => {
                context.onCleanup(() => void order.push('cleanup:3'));
              },
              onStop: () => {
                order.push('onStop');
              },
            });
            await manager.startAll();
            await manager.stopAll();
            expect(order).toEqual([
              'cleanup:3',
              'cleanup:2',
              'cleanup:1',
              'onStop',
            ]);
          },
        );

        it(
          'awaits async cleanups',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const order: string[] = [];
            const manager = new PluginManager(harness.managerContext);
            manager.register({
              name: 'p',
              onStart: (context) => {
                context.onCleanup(async () => {
                  await new Promise((resolve) => setTimeout(
                    resolve,
                    10,
                  ));
                  order.push('slow');
                });
                context.onCleanup(() => void order.push('fast'));
              },
              onStop: () => void order.push('onStop'),
            });
            await manager.startAll();
            await manager.stopAll();
            expect(order).toEqual([
              'fast',
              'slow',
              'onStop',
            ]);
          },
        );

        it(
          'cleanup errors are logged but do not abort shutdown',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const loggerSpy = vi.spyOn(
              harness.logger,
              'error',
            );
            const manager = new PluginManager(harness.managerContext);
            const order: string[] = [];
            manager.register({
              name: 'p',
              onStart: (context) => {
                context.onCleanup(() => void order.push('a'));
                context.onCleanup(() => {
                  order.push('b-throws');
                  throw new Error('boom');
                });
                context.onCleanup(() => void order.push('c'));
              },
              onStop: () => void order.push('onStop'),
            });
            await manager.startAll();
            await manager.stopAll();
            expect(order).toEqual([
              'c',
              'b-throws',
              'a',
              'onStop',
            ]);
            expect(loggerSpy).toHaveBeenCalled();
          },
        );

        it(
          'cleanup that exceeds shutdownStepTimeoutMs is logged and skipped, next cleanup still runs',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const loggerSpy = vi.spyOn(
              harness.logger,
              'error',
            );
            const order: string[] = [];
            const manager = new PluginManager(
              harness.managerContext,
              {
                shutdownStepTimeoutMs: 30,
              },
            );
            manager.register({
              name: 'p',
              onStart: (context) => {
                context.onCleanup(() => void order.push('fast-1'));
                // never resolves
                context.onCleanup(() => new Promise<void>(() => undefined));
                context.onCleanup(() => void order.push('fast-2'));
              },
            });
            await manager.startAll();
            const start = Date.now();
            await manager.stopAll();
            const elapsed = Date.now() - start;
            expect(order).toEqual([
              'fast-2',
              'fast-1',
            ]);
            expect(elapsed).toBeLessThan(200); // not blocked indefinitely
            expect(loggerSpy).toHaveBeenCalled();
            const errorCall = loggerSpy.mock.calls.find((call: unknown[]) => typeof call[1] === 'string' && call[1].includes('timed out'));
            expect(errorCall).toBeDefined();
          },
        );

        it(
          'onStop that exceeds shutdownStepTimeoutMs is logged and shutdown continues',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const loggerSpy = vi.spyOn(
              harness.logger,
              'error',
            );
            const order: string[] = [];
            const manager = new PluginManager(
              harness.managerContext,
              {
                shutdownStepTimeoutMs: 30,
              },
            );
            manager.register({
              name: 'stuck',
              onStart: () => undefined,
              onStop: () => new Promise<void>(() => undefined),
            });
            manager.register({
              name: 'next',
              onStart: () => undefined,
              onStop: () => void order.push('next:stop'),
            });
            await manager.startAll();
            const start = Date.now();
            await manager.stopAll();
            const elapsed = Date.now() - start;
            // 'next' is stopped first (LIFO), then 'stuck' times out.
            expect(order).toEqual(['next:stop']);
            expect(elapsed).toBeLessThan(200);
            const errorCall = loggerSpy.mock.calls.find((call: unknown[]) => typeof call[1] === 'string' && call[1].includes('timed out'));
            expect(errorCall).toBeDefined();
          },
        );

        it(
          'cleanups across multiple plugins run with the plugin in stopAll order',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const order: string[] = [];
            const manager = new PluginManager(harness.managerContext);
            const make = (name: string): Plugin => ({
              name,
              onStart: (context) => {
                context.onCleanup(() => void order.push(`${name}:cleanup`));
              },
              onStop: () => void order.push(`${name}:stop`),
            });
            manager.register(make('a'));
            manager.register(make('b'));
            await manager.startAll();
            await manager.stopAll();
            expect(order).toEqual([
              'b:cleanup',
              'b:stop',
              'a:cleanup',
              'a:stop',
            ]);
          },
        );
      },
    );

    it(
      'plugins without lifecycle hooks are valid',
      async () => {
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register({ name: 'inert' });
        await expect(manager.startAll()).resolves.toBeUndefined();
        await expect(manager.stopAll()).resolves.toBeUndefined();
      },
    );

    describe(
      'dependency resolution',
      () => {
        it(
          'topologically sorts plugins so dependencies setup before dependents',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const order: string[] = [];
            const manager = new PluginManager(harness.managerContext);
            manager.register({
              name: 'consumer',
              dependencies: ['producer'],
              onRegister: () => {
                order.push('consumer');
              },
            });
            manager.register({
              name: 'producer',
              onRegister: () => {
                order.push('producer');
              },
            });
            await manager.setupAll();
            expect(order).toEqual([
              'producer',
              'consumer',
            ]);
          },
        );

        it(
          'preserves input order among plugins at the same dependency depth',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const order: string[] = [];
            const manager = new PluginManager(harness.managerContext);
            for (const name of [
              'a',
              'b',
              'c',
            ]) {
              manager.register({
                name,
                onRegister: () => {
                  order.push(name);
                },
              });
            }
            await manager.setupAll();
            expect(order).toEqual([
              'a',
              'b',
              'c',
            ]);
          },
        );

        it(
          'throws PluginDependencyMissingError naming the missing dep',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const manager = new PluginManager(harness.managerContext);
            manager.register({
              name: 'orphan',
              dependencies: ['ghost'],
            });
            await expect(manager.setupAll()).rejects.toMatchObject({
              name: 'PluginDependencyMissingError',
              metadata: {
                plugin: 'orphan',
                missing: 'ghost',
              },
            });
          },
        );

        it(
          'throws PluginDependencyCycleError with the cycle path',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const manager = new PluginManager(harness.managerContext);
            manager.register({
              name: 'a',
              dependencies: ['b'],
            });
            manager.register({
              name: 'b',
              dependencies: ['c'],
            });
            manager.register({
              name: 'c',
              dependencies: ['a'],
            });
            await expect(manager.setupAll()).rejects.toMatchObject({
              name: 'PluginDependencyCycleError',
              metadata: {
                cycle: [
                  'a',
                  'b',
                  'c',
                  'a',
                ],
              },
            });
          },
        );

        it(
          'sorts a diamond (A → B,C → D) correctly',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const order: string[] = [];
            const manager = new PluginManager(harness.managerContext);
            manager.register({
              name: 'a',
              dependencies: [
                'b',
                'c',
              ],
              onRegister: () => {
                order.push('a');
              },
            });
            manager.register({
              name: 'd',
              onRegister: () => {
                order.push('d');
              },
            });
            manager.register({
              name: 'b',
              dependencies: ['d'],
              onRegister: () => {
                order.push('b');
              },
            });
            manager.register({
              name: 'c',
              dependencies: ['d'],
              onRegister: () => {
                order.push('c');
              },
            });
            await manager.setupAll();
            expect(order[0]).toBe('d');
            expect(order[3]).toBe('a');
            expect(new Set(order.slice(
              1,
              3,
            ))).toEqual(new Set([
              'b',
              'c',
            ]));
          },
        );

        it(
          'startAll and stopAll honor the sorted order (LIFO stop)',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const order: string[] = [];
            const manager = new PluginManager(harness.managerContext);
            manager.register({
              name: 'top',
              dependencies: ['middle'],
              onStart: () => {
                order.push('top:start');
              },
              onStop: () => {
                order.push('top:stop');
              },
            });
            manager.register({
              name: 'middle',
              dependencies: ['bottom'],
              onStart: () => {
                order.push('middle:start');
              },
              onStop: () => {
                order.push('middle:stop');
              },
            });
            manager.register({
              name: 'bottom',
              onStart: () => {
                order.push('bottom:start');
              },
              onStop: () => {
                order.push('bottom:stop');
              },
            });
            await manager.startAll();
            await manager.stopAll();
            expect(order).toEqual([
              'bottom:start',
              'middle:start',
              'top:start',
              'top:stop',
              'middle:stop',
              'bottom:stop',
            ]);
          },
        );
      },
    );

    describe(
      'error normalization',
      () => {
        it(
          'wraps a raw throw from onRegister as PluginRegisterFailedError and rethrows',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const manager = new PluginManager(harness.managerContext);
            const raw = new Error('raw boom');
            manager.register({
              name: 'boom',
              onRegister: () => {
                throw raw;
              },
            });
            const err = await manager.setupAll().then(
              () => undefined,
              (e: unknown) => e,
            ) as { name: string;
              component?: string;
              metadata?: unknown;
              cause?: unknown; };
            expect(err.name).toBe('PluginRegisterFailedError');
            expect(err.component).toBe('plugin:boom');
            expect(err.metadata).toEqual({
              plugin: 'boom',
              phase: 'onRegister',
            });
            expect(err.cause).toBe(raw);
          },
        );

        it(
          'passes a deliberate AppError from onRegister through untouched',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const manager = new PluginManager(harness.managerContext);
            const original = createError({
              name: 'ChannelNotFoundError',
              component: 'Channel',
              message: 'nope',
            });
            manager.register({
              name: 'p',
              onRegister: () => {
                throw original;
              },
            });
            const err = await manager.setupAll().then(
              () => undefined,
              (e: unknown) => e,
            );
            expect(err).toBe(original);
          },
        );

        it(
          'wraps a raw throw from onStart as PluginStartFailedError',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const manager = new PluginManager(harness.managerContext);
            const raw = new TypeError('start boom');
            manager.register({
              name: 'starter',
              onStart: () => {
                throw raw;
              },
            });
            const err = await manager.startAll().then(
              () => undefined,
              (e: unknown) => e,
            ) as { name: string;
              component?: string;
              metadata?: unknown;
              cause?: unknown; };
            expect(err.name).toBe('PluginStartFailedError');
            expect(err.component).toBe('plugin:starter');
            expect(err.metadata).toEqual({
              plugin: 'starter',
              phase: 'onStart',
            });
            expect(err.cause).toBe(raw);
          },
        );

        it(
          'normalizes a raw throw from onStop into a logged PluginStopFailedError without rethrowing',
          async () => {
            const harness = await createTestHarness({ prefix: 'catode-pm-' });
            dataDir = harness.dataDir;
            const logger = fakeLogger();
            const manager = new PluginManager({
              ...harness.managerContext,
              logger,
            });
            manager.register({
              name: 'p',
              onStart: () => undefined,
              onStop: () => {
                throw new Error('stop boom');
              },
            });
            await manager.startAll();
            await expect(manager.stopAll()).resolves.toBeUndefined();
            const errorMock = logger.error as unknown as ReturnType<typeof vi.fn>;
            expect(errorMock).toHaveBeenCalled();
            const logged = errorMock.mock.calls.at(-1)?.[0] as {
              error: { name: string;
                component?: string;
                metadata?: unknown; };
            };
            expect(logged.error.name).toBe('PluginStopFailedError');
            expect(logged.error.component).toBe('plugin:p');
            expect(logged.error.metadata).toEqual({
              plugin: 'p',
              phase: 'onStop',
            });
          },
        );
      },
    );

    describe(
      'failedStart',
      () => {
        const managerWith = async (plugins: Plugin[]): Promise<PluginManager> => {
          const harness = await createTestHarness({ prefix: 'catode-pm-' });
          dataDir = harness.dataDir;
          const manager = new PluginManager(harness.managerContext);
          for (const plugin of plugins) {
            manager.register(plugin);
          }
          return manager;
        };

        it(
          'is undefined when every plugin started',
          async () => {
            const manager = await managerWith([{ name: 'a' }]);
            await manager.startAll();
            expect(manager.failedStart()).toBeUndefined();
          },
        );

        it(
          'names the plugin whose onRegister threw, whatever it threw',
          async () => {
            const thrown = createError({
              name: 'SomethingElseError',
              component: 'store',
              message: 'not about this plugin',
              metadata: { plugin: 'another' },
            });
            const manager = await managerWith([
              { name: 'a' },
              {
                name: 'b',
                onRegister: () => {
                  throw thrown;
                },
              },
            ]);
            await expect(manager.setupAll()).rejects.toBe(thrown);
            expect(manager.failedStart()).toEqual({
              phase: 'onRegister',
              plugins: ['b'],
            });
          },
        );

        it(
          'names the plugin whose onStart threw',
          async () => {
            const manager = await managerWith([
              { name: 'a' },
              {
                name: 'b',
                onStart: () => {
                  throw new Error('start boom');
                },
              },
              { name: 'c' },
            ]);
            await expect(manager.startAll()).rejects.toMatchObject({ name: 'PluginStartFailedError' });
            expect(manager.failedStart()).toEqual({
              phase: 'onStart',
              plugins: ['b'],
            });
          },
        );

        it(
          'gives the phase of a dependency nobody registered; the error names the plugin that declares it',
          async () => {
            const manager = await managerWith([
              { name: 'a' },
              {
                name: 'b',
                dependencies: ['gone'],
              },
            ]);
            await expect(manager.setupAll()).rejects.toMatchObject({
              name: 'PluginDependencyMissingError',
              metadata: {
                plugin: 'b',
                missing: 'gone',
              },
            });
            expect(manager.failedStart()).toEqual({
              phase: 'dependency',
              plugins: [],
            });
          },
        );

        it(
          'names every plugin of a dependency cycle, and no plugin outside it',
          async () => {
            const manager = await managerWith([
              {
                name: 'outside',
                dependencies: ['a'],
              },
              {
                name: 'a',
                dependencies: ['b'],
              },
              {
                name: 'b',
                dependencies: ['a'],
              },
            ]);
            await expect(manager.setupAll()).rejects.toMatchObject({ name: 'PluginDependencyCycleError' });
            expect(manager.failedStart()).toEqual({
              phase: 'dependency',
              plugins: [
                'a',
                'b',
              ],
            });
          },
        );

        it(
          'gives the phase of a query over a slice nobody registered; the error names the plugin that registered it',
          async () => {
            const manager = await managerWith([
              {
                name: 'a',
                onRegister: (context) => {
                  context.queries.register({
                    name: 'a:fine',
                    slices: [],
                    schema: z.object({}),
                    select: () => 1,
                  });
                },
              },
              {
                name: 'b',
                onRegister: (context) => {
                  context.queries.register({
                    name: 'b:broken',
                    slices: ['gone'],
                    schema: z.object({}),
                    select: (_state: { gone: unknown }) => 1,
                  });
                },
              },
            ]);
            await expect(manager.setupAll()).rejects.toMatchObject({
              name: 'QuerySliceMissingError',
              metadata: {
                query: 'b:broken',
                missing: ['gone'],
                plugin: 'b',
              },
            });
            expect(manager.failedStart()).toEqual({
              phase: 'onRegister',
              plugins: [],
            });
          },
        );

        it(
          'names the plugin that registers such a query in onStart, as the hook\'s owner and in the error',
          async () => {
            const manager = await managerWith([
              { name: 'a' },
              {
                name: 'b',
                onStart: (context) => {
                  context.queries.register({
                    name: 'b:late',
                    slices: ['gone'],
                    schema: z.object({}),
                    select: (_state: { gone: unknown }) => 1,
                  });
                },
              },
            ]);
            await expect(manager.startAll()).rejects.toMatchObject({
              name: 'QuerySliceMissingError',
              metadata: { plugin: 'b' },
            });
            expect(manager.failedStart()).toEqual({
              phase: 'onStart',
              plugins: ['b'],
            });
          },
        );

        it(
          'runs the cleanups queued in onRegister when a later onRegister threw and nothing started',
          async () => {
            const order: string[] = [];
            const manager = await managerWith([
              {
                name: 'a',
                onRegister: (context) => {
                  context.onCleanup(() => void order.push('a:cleanup'));
                },
                onStop: () => void order.push('a:onStop'),
              },
              {
                name: 'b',
                onRegister: (context) => {
                  context.onCleanup(() => void order.push('b:cleanup'));
                  throw new Error('register boom');
                },
              },
            ]);
            await expect(manager.setupAll()).rejects.toThrow('register boom');
            await manager.stopAll();
            expect(order).toEqual([
              'b:cleanup',
              'a:cleanup',
            ]);
          },
        );

        it(
          'stops in reverse dependency order when an onStart threw: cleanups of every plugin, onStop only of those that started',
          async () => {
            const order: string[] = [];
            const tracked = (
              name: string,
              rest: Partial<Plugin> = {},
            ): Plugin => ({
              name,
              onRegister: (context) => {
                context.onCleanup(() => void order.push(`${name}:cleanup`));
              },
              onStop: () => void order.push(`${name}:onStop`),
              ...rest,
            });
            const manager = await managerWith([
              tracked(
                'c',
                { dependencies: ['b'] },
              ),
              tracked(
                'b',
                {
                  dependencies: ['a'],
                  onStart: () => {
                    throw new Error('start boom');
                  },
                },
              ),
              tracked('a'),
            ]);
            await expect(manager.startAll()).rejects.toThrow('start boom');
            await manager.stopAll();
            expect(order).toEqual([
              'c:cleanup',
              'b:cleanup',
              'b:onStop',
              'a:cleanup',
              'a:onStop',
            ]);

            await manager.stopAll();
            expect(order).toHaveLength(5);
          },
        );

        it.each([
          {
            when: 'setupAll was never called',
            dependencies: [],
            isSetUp: false,
          },
          {
            when: 'the dependency check failed',
            dependencies: ['gone'],
            isSetUp: true,
          },
        ])(
          'has nothing to stop when $when: no hook has run, and the plugins are in registration order',
          async ({
            dependencies,
            isSetUp,
          }) => {
            const onRegister = vi.fn();
            const onStop = vi.fn();
            const manager = await managerWith([
              {
                name: 'a',
                dependencies,
                onRegister,
                onStop,
              },
            ]);
            if (isSetUp) {
              await expect(manager.setupAll()).rejects.toMatchObject({ name: 'PluginDependencyMissingError' });
            }
            await manager.stopAll();
            expect(onRegister).not.toHaveBeenCalled();
            expect(onStop).not.toHaveBeenCalled();
          },
        );
      },
    );

    it(
      'binds a plugin\'s httpRoutes to that plugin\'s own context, whichever plugin mounts them',
      async () => {
        const owner: Plugin<{ greeting: string }> = {
          name: 'owner',
          configSchema: z.object({ greeting: z.string() }),
          httpRoutes: vi.fn(),
        };
        let routes: PluginContext['pluginRoutes'] = [];
        const transport: Plugin = {
          name: 'transport',
          onStart: (context) => {
            routes = context.pluginRoutes;
          },
        };
        const harness = await createTestHarness({
          prefix: 'catode-pm-',
          plugins: [
            owner,
            transport,
          ],
          configRaw: { owner: { greeting: 'hi' } },
        });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(owner);
        manager.register(transport);
        await manager.setupAll();
        await manager.startAll();

        expect(routes.map((entry) => entry.plugin)).toEqual(['owner']);
        const app = {} as HttpServer;
        await routes[0]?.mount(app);
        const [
          mountedApp,
          context,
        ] = vi.mocked(owner.httpRoutes as NonNullable<typeof owner.httpRoutes>).mock.calls[0] ?? [];
        expect(mountedApp).toBe(app);
        expect(context?.pluginName).toBe('owner');
        expect(context?.config).toEqual({ greeting: 'hi' });
        expect(context?.createError({
          name: 'OwnerError',
          message: 'x',
        }).component).toBe('plugin:owner');
      },
    );

    it(
      'gives each plugin timer ids of its own',
      async () => {
        const command: string = 'nothing:here';
        const schedulesReset = (name: string): Plugin => ({
          name,
          onStart: (context) => {
            context.scheduler.scheduleOnce({
              id: 'reset',
              delayMs: 60_000,
              command,
            });
          },
        });
        const harness = await createTestHarness({ prefix: 'catode-pm-' });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(schedulesReset('queue'));
        manager.register(schedulesReset('tickets'));
        await manager.setupAll();
        await manager.startAll();

        expect(harness.scheduler.has('queue:reset')).toBe(true);
        expect(harness.scheduler.has('tickets:reset')).toBe(true);
      },
    );
  },
);
