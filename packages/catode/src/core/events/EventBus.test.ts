import {
  describe,
  it,
  expect,
  vi,
} from 'vitest';
import { EventBus } from './EventBus';

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'test:a': { value: number };
    'test:b': { tag: string };
    'test:throws': Record<string, never>;
    'test:async': Record<string, never>;
  }
}

const noopOnError = (): void => undefined;

describe(
  'EventBus',
  () => {
    it(
      'delivers payload to a registered handler',
      () => {
        const bus = new EventBus({ onError: noopOnError });
        const handler = vi.fn();
        bus.on(
          'test:a',
          handler,
        );
        bus.emit(
          'test:a',
          { value: 42 },
        );
        expect(handler).toHaveBeenCalledOnce();
        expect(handler.mock.calls[0]?.[0]).toEqual({ value: 42 });
      },
    );

    it(
      'delivers to multiple handlers in registration order',
      () => {
        const bus = new EventBus({ onError: noopOnError });
        const calls: string[] = [];
        bus.on(
          'test:a',
          () => void calls.push('first'),
        );
        bus.on(
          'test:a',
          () => void calls.push('second'),
        );
        bus.on(
          'test:a',
          () => void calls.push('third'),
        );
        bus.emit(
          'test:a',
          { value: 1 },
        );
        expect(calls).toEqual([
          'first',
          'second',
          'third',
        ]);
      },
    );

    it(
      'off removes a handler',
      () => {
        const bus = new EventBus({ onError: noopOnError });
        const handler = vi.fn();
        bus.on(
          'test:a',
          handler,
        );
        bus.off(
          'test:a',
          handler,
        );
        bus.emit(
          'test:a',
          { value: 1 },
        );
        expect(handler).not.toHaveBeenCalled();
      },
    );

    it(
      'emit with no listeners is a no-op',
      () => {
        const bus = new EventBus({ onError: noopOnError });
        expect(() => bus.emit(
          'test:a',
          { value: 1 },
        )).not.toThrow();
      },
    );

    it(
      'mutating handler set during dispatch does not affect current dispatch',
      () => {
        const bus = new EventBus({ onError: noopOnError });
        const calls: string[] = [];
        const second = (): void => void calls.push('second');
        bus.on(
          'test:a',
          () => {
            calls.push('first');
            bus.off(
              'test:a',
              second,
            );
          },
        );
        bus.on(
          'test:a',
          second,
        );
        bus.emit(
          'test:a',
          { value: 1 },
        );
        expect(calls).toEqual([
          'first',
          'second',
        ]);
      },
    );

    it(
      'one handler throwing does not prevent others from running',
      () => {
        const onError = vi.fn();
        const bus = new EventBus({ onError });
        const after = vi.fn();
        bus.on(
          'test:throws',
          () => {
            throw new Error('boom');
          },
        );
        bus.on(
          'test:throws',
          after,
        );
        bus.emit(
          'test:throws',
          {},
        );
        expect(after).toHaveBeenCalledOnce();
        expect(onError).toHaveBeenCalledOnce();
        expect(onError.mock.calls[0]?.[0]).toBeInstanceOf(Error);
        expect(onError.mock.calls[0]?.[1]).toBe('test:throws');
      },
    );

    it(
      'async handler rejection is reported via onError',
      async () => {
        const onError = vi.fn();
        const bus = new EventBus({ onError });
        bus.on(
          'test:async',
          async () => {
            throw new Error('async boom');
          },
        );
        bus.emit(
          'test:async',
          {},
        );
        await new Promise((resolve) => setImmediate(resolve));
        expect(onError).toHaveBeenCalledOnce();
        expect((onError.mock.calls[0]?.[0] as Error).message).toBe('async boom');
      },
    );

    describe(
      'observe',
      () => {
        it(
          'fires for every emitted event',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const observer = vi.fn();
            bus.observe(observer);
            bus.emit(
              'test:a',
              { value: 1 },
            );
            bus.emit(
              'test:b',
              { tag: 'x' },
            );
            expect(observer).toHaveBeenCalledTimes(2);
            expect(observer.mock.calls[0]).toEqual([
              'test:a',
              { value: 1 },
            ]);
            expect(observer.mock.calls[1]).toEqual([
              'test:b',
              { tag: 'x' },
            ]);
          },
        );

        it(
          'fires after handlers',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const order: string[] = [];
            bus.on(
              'test:a',
              () => void order.push('handler'),
            );
            bus.observe(() => void order.push('observer'));
            bus.emit(
              'test:a',
              { value: 1 },
            );
            expect(order).toEqual([
              'handler',
              'observer',
            ]);
          },
        );

        it(
          'observer error is routed to onError without breaking dispatch',
          () => {
            const onError = vi.fn();
            const bus = new EventBus({ onError });
            const second = vi.fn();
            bus.observe(() => {
              throw new Error('observer boom');
            });
            bus.observe(second);
            bus.emit(
              'test:a',
              { value: 1 },
            );
            expect(second).toHaveBeenCalledOnce();
            expect(onError).toHaveBeenCalledOnce();
          },
        );

        it(
          'returned unsubscribe stops the observer',
          () => {
            const bus = new EventBus({ onError: noopOnError });
            const observer = vi.fn();
            const off = bus.observe(observer);
            bus.emit(
              'test:a',
              { value: 1 },
            );
            off();
            bus.emit(
              'test:a',
              { value: 2 },
            );
            expect(observer).toHaveBeenCalledOnce();
          },
        );
      },
    );
  },
);
