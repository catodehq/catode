import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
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
import { EventBus } from '@/core/events';
import { createLogger } from '@/core/logger';
import { fakeLogger } from '@/test-fixtures/fakeLogger';
import { Store } from './Store';
import type { Slice } from './types';

const logger = createLogger({ level: 'silent' });
const noopOnError = (): void => undefined;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'counter:bump': { by: number };
    'counter:reset': void;
    'unrelated:event': void;
  }
}

type CounterState = { value: number };

const counterSlice = (): Slice<CounterState> => ({
  name: 'counter',
  initialState: { value: 0 },
  reducer: (
    state,
    event,
    payload,
  ) => {
    switch (event) {
      case 'counter:bump':
        return { value: state.value + (payload as { by: number }).by };
      case 'counter:reset':
        return { value: 0 };
      default:
        return state;
    }
  },
});

const persistentCounterSlice = (): Slice<CounterState> => ({
  ...counterSlice(),
  persistent: true,
  stateSchema: z.object({ value: z.number() }),
});

describe(
  'Store',
  () => {
    let dir: string;

    beforeEach(async () => {
      dir = await mkdtemp(join(
        tmpdir(),
        'catode-store-',
      ));
    });

    afterEach(async () => {
      await rm(
        dir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    describe(
      'register / slice',
      () => {
        it(
          'register returns a typed handle with initial state',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            const counter = store.register<CounterState>(counterSlice());
            expect(counter.name).toBe('counter');
            expect(counter.get()).toEqual({ value: 0 });
          },
        );

        it(
          'throws on duplicate slice registration',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            store.register(counterSlice());
            expect(() => store.register(counterSlice())).toThrow(/already registered/);
          },
        );

        it(
          'slice<S>(name) returns handle for registered slice',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            store.register(counterSlice());
            const handle = store.slice<CounterState>('counter');
            expect(handle.get()).toEqual({ value: 0 });
          },
        );

        it(
          'slice<S>(name) throws for unknown slice',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            expect(() => store.slice<CounterState>('missing')).toThrow(/not registered/);
          },
        );
      },
    );

    describe(
      'reducer dispatch',
      () => {
        it(
          'emit triggers reducer; state reflects change after emit returns',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            const counter = store.register(counterSlice());
            bus.emit(
              'counter:bump',
              { by: 5 },
            );
            expect(counter.get()).toEqual({ value: 5 });
            bus.emit(
              'counter:bump',
              { by: 3 },
            );
            expect(counter.get()).toEqual({ value: 8 });
          },
        );

        it(
          'reducer returning same reference does not change state',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            const counter = store.register(counterSlice());
            const before = counter.get();
            bus.emit(
              'unrelated:event',
              {},
            );
            expect(counter.get()).toBe(before);
          },
        );

        it(
          'a reducer can react to events from other plugins',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            store.register<CounterState>({
              name: 'mirror',
              initialState: { value: 0 },
              reducer: (
                state,
                event,
                payload,
              ) => {
                if (event === 'counter:bump') {
                  return { value: state.value + (payload as { by: number }).by };
                }
                return state;
              },
            });
            bus.emit(
              'counter:bump',
              { by: 7 },
            );
            expect(store.slice<CounterState>('mirror').get()).toEqual({ value: 7 });
          },
        );

        describe(
          'a reducer that throws',
          () => {
            const failure = new Error('reducer failed');
            const failingSlice = (): Slice<CounterState> => ({
              ...counterSlice(),
              name: 'failing',
              reducer: (
                state,
                event,
              ) => {
                if (event === 'counter:bump') {
                  throw failure;
                }
                return event === 'counter:reset' ? { value: 0 } : state;
              },
            });

            it(
              'is logged with its slice and the event, and does not reach the bus',
              () => {
                const onError = vi.fn();
                const spied = fakeLogger();
                const bus = new EventBus({ onError });
                const store = new Store(
                  bus,
                  dir,
                  { logger: spied },
                );
                store.register(failingSlice());
                bus.emit(
                  'counter:bump',
                  { by: 1 },
                );
                expect(onError).not.toHaveBeenCalled();
                expect(spied.error).toHaveBeenCalledExactlyOnceWith(
                  {
                    slice: 'failing',
                    event: 'counter:bump',
                    error: expect.objectContaining({
                      name: 'SliceReducerFailedError',
                      component: 'store',
                      metadata: {
                        slice: 'failing',
                        event: 'counter:bump',
                      },
                      cause: failure,
                    }),
                  },
                  'slice reducer threw, state kept',
                );
              },
            );

            it(
              'does not keep the slices after its own from the event',
              () => {
                const bus = new EventBus({ onError: noopOnError });
                const store = new Store(
                  bus,
                  dir,
                  { logger },
                );
                store.register(failingSlice());
                const counter = store.register(counterSlice());
                bus.emit(
                  'counter:bump',
                  { by: 2 },
                );
                expect(counter.get()).toEqual({ value: 2 });
              },
            );

            it(
              'keeps its state, tells no subscriber, and reduces the next event',
              () => {
                const bus = new EventBus({ onError: noopOnError });
                const store = new Store(
                  bus,
                  dir,
                  { logger },
                );
                const failing = store.register({
                  ...failingSlice(),
                  initialState: { value: 5 },
                });
                const listener = vi.fn();
                failing.subscribe(
                  (s) => s.value,
                  listener,
                );
                bus.emit(
                  'counter:bump',
                  { by: 1 },
                );
                expect(failing.get()).toEqual({ value: 5 });
                expect(listener).not.toHaveBeenCalled();
                bus.emit(
                  'counter:reset',
                  undefined,
                );
                expect(failing.get()).toEqual({ value: 0 });
                expect(listener).toHaveBeenCalledExactlyOnceWith(
                  0,
                  5,
                );
              },
            );
          },
        );
      },
    );

    describe(
      'subscriptions',
      () => {
        it(
          'fires when selected value changes',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            const counter = store.register(counterSlice());
            const listener = vi.fn();
            counter.subscribe(
              (s) => s.value,
              listener,
            );
            bus.emit(
              'counter:bump',
              { by: 1 },
            );
            expect(listener).toHaveBeenCalledOnce();
            expect(listener.mock.calls[0]).toEqual([
              1,
              0,
            ]);
          },
        );

        it(
          'does not fire when selected value is unchanged (===)',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            const counter = store.register<CounterState & { tag: string }>({
              name: 'counter',
              initialState: {
                value: 0,
                tag: 'a',
              },
              reducer: (
                s,
                e,
              ) =>
                e === 'counter:bump'
                  ? {
                      ...s,
                      tag: 'b',
                    }
                  : s,
            });
            const listener = vi.fn();
            counter.subscribe(
              (s) => s.value,
              listener,
            );
            bus.emit(
              'counter:bump',
              { by: 99 },
            );
            expect(listener).not.toHaveBeenCalled();
          },
        );

        it(
          'unsubscribe stops further notifications',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            const counter = store.register(counterSlice());
            const listener = vi.fn();
            const off = counter.subscribe(
              (s) => s.value,
              listener,
            );
            bus.emit(
              'counter:bump',
              { by: 1 },
            );
            off();
            bus.emit(
              'counter:bump',
              { by: 1 },
            );
            expect(listener).toHaveBeenCalledOnce();
          },
        );

        it(
          'multiple subscribers are independent',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            const counter = store.register(counterSlice());
            const a = vi.fn();
            const b = vi.fn();
            counter.subscribe(
              (s) => s.value,
              a,
            );
            counter.subscribe(
              (s) => s.value,
              b,
            );
            bus.emit(
              'counter:bump',
              { by: 1 },
            );
            expect(a).toHaveBeenCalledOnce();
            expect(b).toHaveBeenCalledOnce();
          },
        );

        describe(
          'a subscriber that throws',
          () => {
            const failure = new Error('subscriber failed');
            const fail = (): never => {
              throw failure;
            };

            it(
              'is logged with its slice and does not reach the bus',
              () => {
                const onError = vi.fn();
                const spied = fakeLogger();
                const bus = new EventBus({ onError });
                const store = new Store(
                  bus,
                  dir,
                  { logger: spied },
                );
                store.register(counterSlice()).subscribe(
                  (s) => s.value,
                  fail,
                );
                bus.emit(
                  'counter:bump',
                  { by: 1 },
                );
                expect(onError).not.toHaveBeenCalled();
                expect(spied.error).toHaveBeenCalledExactlyOnceWith(
                  {
                    slice: 'counter',
                    error: expect.objectContaining({
                      name: 'SliceSubscriberFailedError',
                      component: 'store',
                      metadata: { slice: 'counter' },
                      cause: failure,
                    }),
                  },
                  'slice subscriber threw',
                );
              },
            );

            it(
              'does not stop the subscribers after it',
              () => {
                const bus = new EventBus({ onError: noopOnError });
                const store = new Store(
                  bus,
                  dir,
                  { logger },
                );
                const counter = store.register(counterSlice());
                const after = vi.fn();
                counter.subscribe(
                  (s) => s.value,
                  fail,
                );
                counter.subscribe(
                  (s) => s.value,
                  after,
                );
                bus.emit(
                  'counter:bump',
                  { by: 1 },
                );
                expect(after).toHaveBeenCalledExactlyOnceWith(
                  1,
                  0,
                );
              },
            );

            it(
              'does not keep the slices after its own from the event',
              () => {
                const bus = new EventBus({ onError: noopOnError });
                const store = new Store(
                  bus,
                  dir,
                  { logger },
                );
                store.register(counterSlice()).subscribe(
                  (s) => s.value,
                  fail,
                );
                const tally = store.register({
                  ...counterSlice(),
                  name: 'tally',
                });
                bus.emit(
                  'counter:bump',
                  { by: 2 },
                );
                expect(tally.get()).toEqual({ value: 2 });
              },
            );

            it(
              'does not keep its slice from being written',
              async () => {
                const bus = new EventBus({ onError: noopOnError });
                const store = new Store(
                  bus,
                  dir,
                  { logger },
                );
                store.register(persistentCounterSlice()).subscribe(
                  (s) => s.value,
                  fail,
                );
                bus.emit(
                  'counter:bump',
                  { by: 3 },
                );
                await store.flush();
                const content = await readFile(
                  join(
                    dir,
                    'state',
                    'counter.json',
                  ),
                  'utf8',
                );
                expect(JSON.parse(content)).toEqual({ value: 3 });
              },
            );

            it(
              'is told of the next change',
              () => {
                const bus = new EventBus({ onError: noopOnError });
                const store = new Store(
                  bus,
                  dir,
                  { logger },
                );
                const listener = vi.fn().mockImplementationOnce(fail);
                store.register(counterSlice()).subscribe(
                  (s) => s.value,
                  listener,
                );
                bus.emit(
                  'counter:bump',
                  { by: 1 },
                );
                bus.emit(
                  'counter:bump',
                  { by: 1 },
                );
                expect(listener).toHaveBeenLastCalledWith(
                  2,
                  1,
                );
              },
            );
          },
        );
      },
    );

    describe(
      'persistence',
      () => {
        it(
          'writes snapshot to data/state/<name>.json after debounce',
          async () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              {
                logger,
                debounceMs: 10,
              },
            );
            store.register(persistentCounterSlice());
            bus.emit(
              'counter:bump',
              { by: 4 },
            );
            await new Promise((r) => setTimeout(
              r,
              30,
            ));
            const content = await readFile(
              join(
                dir,
                'state',
                'counter.json',
              ),
              'utf8',
            );
            expect(JSON.parse(content)).toEqual({ value: 4 });
          },
        );

        it(
          'non-persistent slices do not write to disk',
          async () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              {
                logger,
                debounceMs: 10,
              },
            );
            store.register(counterSlice());
            bus.emit(
              'counter:bump',
              { by: 4 },
            );
            await new Promise((r) => setTimeout(
              r,
              30,
            ));
            await expect(readFile(
              join(
                dir,
                'state',
                'counter.json',
              ),
              'utf8',
            )).rejects.toThrow();
          },
        );

        it(
          'debounce coalesces rapid writes',
          async () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              {
                logger,
                debounceMs: 30,
              },
            );
            store.register(persistentCounterSlice());
            bus.emit(
              'counter:bump',
              { by: 1 },
            );
            bus.emit(
              'counter:bump',
              { by: 1 },
            );
            bus.emit(
              'counter:bump',
              { by: 1 },
            );
            await new Promise((r) => setTimeout(
              r,
              50,
            ));
            const content = await readFile(
              join(
                dir,
                'state',
                'counter.json',
              ),
              'utf8',
            );
            expect(JSON.parse(content)).toEqual({ value: 3 });
          },
        );

        it(
          'maxDeferredMs caps how long a chatty slice can postpone its snapshot',
          async () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              {
                logger,
                debounceMs: 100,
                maxDeferredMs: 50,
              },
            );
            store.register(persistentCounterSlice());

            const start = Date.now();
            let bumps = 0;
            const interval = setInterval(
              () => {
                bus.emit(
                  'counter:bump',
                  { by: 1 },
                );
                bumps += 1;
              },
              10,
            );
            await new Promise((r) => setTimeout(
              r,
              80,
            ));
            clearInterval(interval);

            const content = await readFile(
              join(
                dir,
                'state',
                'counter.json',
              ),
              'utf8',
            );
            const persisted = JSON.parse(content) as { value: number };
            expect(persisted.value).toBeGreaterThan(0);
            expect(persisted.value).toBeLessThanOrEqual(bumps);
            expect(Date.now() - start).toBeLessThan(80 + 50);
          },
        );

        it(
          'flush() writes pending changes immediately',
          async () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              {
                logger,
                debounceMs: 60_000,
              },
            );
            store.register(persistentCounterSlice());
            bus.emit(
              'counter:bump',
              { by: 9 },
            );
            await store.flush();
            const content = await readFile(
              join(
                dir,
                'state',
                'counter.json',
              ),
              'utf8',
            );
            expect(JSON.parse(content)).toEqual({ value: 9 });
          },
        );

        it(
          'flush() waits for a write that has already started',
          async () => {
            vi.useFakeTimers();
            try {
              const bus = new EventBus({ onError: noopOnError });
              const store = new Store(
                bus,
                dir,
                {
                  logger,
                  debounceMs: 50,
                },
              );
              store.register(persistentCounterSlice());
              bus.emit(
                'counter:bump',
                { by: 4 },
              );
              vi.advanceTimersByTime(50);
              await store.flush();
              const content = await readFile(
                join(
                  dir,
                  'state',
                  'counter.json',
                ),
                'utf8',
              );
              expect(JSON.parse(content)).toEqual({ value: 4 });
            } finally {
              vi.useRealTimers();
            }
          },
        );

        it(
          'rehydrate loads persisted state for persistent slices',
          async () => {
            const path = join(
              dir,
              'state',
              'counter.json',
            );
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            const seedDir = join(
              dir,
              'state',
            );
            await rm(
              seedDir,
              {
                recursive: true,
                force: true,
              },
            ).catch(() => {});
            const { mkdir } = await import('node:fs/promises');
            await mkdir(
              seedDir,
              { recursive: true },
            );
            await writeFile(
              path,
              JSON.stringify({ value: 42 }),
            );

            const counter = store.register(persistentCounterSlice());
            await store.rehydrate();
            expect(counter.get()).toEqual({ value: 42 });
          },
        );

        it(
          'rehydrate falls back to initial state when snapshot is missing',
          async () => {
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            const counter = store.register(persistentCounterSlice());
            await store.rehydrate();
            expect(counter.get()).toEqual({ value: 0 });
          },
        );

        it.each([
          [
            'does not match the slice schema',
            JSON.stringify({ value: 'forty-two' }),
          ],
          [
            'is not valid JSON',
            '{ value: ',
          ],
        ])(
          'rehydrate keeps initial state and quarantines a snapshot that %s',
          async (
            _case,
            content,
          ) => {
            const path = join(
              dir,
              'state',
              'counter.json',
            );
            await mkdir(
              join(
                dir,
                'state',
              ),
              { recursive: true },
            );
            await writeFile(
              path,
              content,
            );

            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            const counter = store.register(persistentCounterSlice());
            await store.rehydrate();

            expect(counter.get()).toEqual({ value: 0 });
            await expect(readFile(
              `${path}.invalid`,
              'utf8',
            )).resolves.toBe(content);
            await expect(readFile(
              path,
              'utf8',
            )).rejects.toMatchObject({ code: 'ENOENT' });
          },
        );

        it(
          'rehydrate silently updates existing subscriptions to post-rehydrate state',
          async () => {
            const path = join(
              dir,
              'state',
              'counter.json',
            );
            const seedDir = join(
              dir,
              'state',
            );
            const { mkdir } = await import('node:fs/promises');
            await mkdir(
              seedDir,
              { recursive: true },
            );
            await writeFile(
              path,
              JSON.stringify({ value: 42 }),
            );

            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            const counter = store.register(persistentCounterSlice());

            const listener = vi.fn();
            counter.subscribe(
              (state) => state.value,
              listener,
            );

            await store.rehydrate();

            expect(listener).not.toHaveBeenCalled();

            bus.emit(
              'counter:bump',
              { by: 1 },
            );
            expect(listener).toHaveBeenCalledOnce();
            expect(listener.mock.calls[0]).toEqual([
              43,
              42,
            ]);
          },
        );

        it(
          'rehydrate ignores snapshots for non-persistent slices',
          async () => {
            const seedDir = join(
              dir,
              'state',
            );
            const { mkdir } = await import('node:fs/promises');
            await mkdir(
              seedDir,
              { recursive: true },
            );
            await writeFile(
              join(
                seedDir,
                'counter.json',
              ),
              JSON.stringify({ value: 999 }),
            );
            const bus = new EventBus({ onError: noopOnError });
            const store = new Store(
              bus,
              dir,
              { logger },
            );
            const counter = store.register(counterSlice());
            await store.rehydrate();
            expect(counter.get()).toEqual({ value: 0 });
          },
        );
      },
    );
  },
);
