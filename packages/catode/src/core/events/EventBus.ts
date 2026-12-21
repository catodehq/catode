import type { EventMap } from '@catode/catode';
import type { EventHandler } from './types';

export type EventBusErrorHandler = (error: unknown, event: string, payload: unknown) => void;

export type EventBusObserver = (name: string, payload: unknown) => void;

export type EventBusOptions = {
  onError: EventBusErrorHandler;
};

export class EventBus {
  private readonly handlers = new Map<string, Set<EventHandler<unknown>>>();
  private readonly observers = new Set<EventBusObserver>();
  private readonly onError: EventBusErrorHandler;

  constructor(options: EventBusOptions) {
    this.onError = options.onError;
  }

  emit<T extends keyof EventMap>(
    name: T,
    ...args: EventMap[T] extends void ? [] : [payload: EventMap[T]]
  ): void;
  emit(name: string, payload: unknown): void;
  emit(
    name: string,
    payload?: unknown,
  ): void {
    const set = this.handlers.get(name);
    if (set && set.size > 0) {
      const snapshot = [...set];
      for (const handler of snapshot) {
        try {
          const result = handler(payload);
          if (result instanceof Promise) {
            result.catch((error) => this.onError(
              error,
              name,
              payload,
            ));
          }
        } catch (error) {
          this.onError(
            error,
            name,
            payload,
          );
        }
      }
    }
    if (this.observers.size > 0) {
      const snapshot = [...this.observers];
      for (const observer of snapshot) {
        try {
          observer(
            name,
            payload,
          );
        } catch (error) {
          this.onError(
            error,
            name,
            payload,
          );
        }
      }
    }
  }

  on<T extends keyof EventMap>(
    name: T,
    handler: EventHandler<EventMap[T]>,
  ): void {
    let set = this.handlers.get(name as string);
    if (!set) {
      set = new Set();
      this.handlers.set(
        name as string,
        set,
      );
    }
    set.add(handler as EventHandler<unknown>);
  }

  off<T extends keyof EventMap>(
    name: T,
    handler: EventHandler<EventMap[T]>,
  ): void {
    this.handlers.get(name as string)?.delete(handler as EventHandler<unknown>);
  }

  observe(observer: EventBusObserver): () => void {
    this.observers.add(observer);
    return () => {
      this.observers.delete(observer);
    };
  }
}
