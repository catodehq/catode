import { join } from 'node:path';
import type { EventBus } from '@/core/events';
import type { Logger } from '@/core/logger';
import {
  createError,
  ensureAppError,
} from '@/lib/errors';
import {
  assertSliceVersions,
  restoreSnapshot,
  toStored,
} from './migration';
import type { RestoredSnapshot } from './migration';
import {
  keepSnapshotVersion,
  quarantineSnapshot,
  readSnapshot,
  writeSnapshot,
} from './snapshot';
import type {
  DeepReadonly,
  PersistentSlice,
  Slice,
  SliceHandle,
} from './types';

type Subscription = {
  selector: (state: unknown) => unknown;
  listener: (next: unknown, previous: unknown) => void;
  last: unknown;
};

type Entry = {
  definition: Slice<unknown>;
  state: unknown;
  subscriptions: Set<Subscription>;
  pendingWrite: NodeJS.Timeout | null;
  firstDirtyAt: number | null;
  inFlightWrite: Promise<void> | null;
};

export type StoreOptions = {
  /** Quiescent debounce before a dirty slice persists; defaults to 100ms. */
  debounceMs?: number;
  /** Hard cap on deferred persistence regardless of debounce activity; defaults to 2000ms. */
  maxDeferredMs?: number;
  logger: Logger;
};

export class Store {
  private readonly entries = new Map<string, Entry>();
  private readonly debounceMs: number;
  private readonly maxDeferredMs: number;
  private readonly logger: Logger;

  constructor(
    bus: EventBus,
    private readonly dataDir: string,
    options: StoreOptions,
  ) {
    this.debounceMs = options.debounceMs ?? 100;
    this.maxDeferredMs = options.maxDeferredMs ?? 2000;
    this.logger = options.logger;
    bus.observe((
      name,
      payload,
    ) => this.dispatch(
      name,
      payload,
    ));
  }

  register<S>(definition: Slice<S>): SliceHandle<S> {
    if (this.entries.has(definition.name)) {
      throw createError({
        name: 'SliceAlreadyRegisteredError',
        component: 'store',
        message: `Slice '${definition.name}' already registered`,
        metadata: { slice: definition.name },
      });
    }
    if (definition.persistent) {
      assertSliceVersions(definition as PersistentSlice<unknown>);
    }
    this.entries.set(
      definition.name,
      {
        definition: definition as Slice<unknown>,
        state: definition.initialState,
        subscriptions: new Set(),
        pendingWrite: null,
        firstDirtyAt: null,
        inFlightWrite: null,
      },
    );
    return this.handle<S>(definition.name);
  }

  slice<S>(name: string): SliceHandle<S> {
    if (!this.entries.has(name)) {
      throw createError({
        name: 'SliceNotRegisteredError',
        component: 'store',
        message: `Slice '${name}' not registered`,
        metadata: { slice: name },
      });
    }
    return this.handle<S>(name);
  }

  getSliceNames(): string[] {
    return [...this.entries.keys()];
  }

  getSnapshot(): Record<string, unknown> {
    const snapshot: Record<string, unknown> = {};
    for (const [
      name,
      entry,
    ] of this.entries) {
      snapshot[name] = entry.state;
    }
    return snapshot;
  }

  async rehydrate(): Promise<void> {
    const migratedWrites: Promise<void>[] = [];
    for (const entry of this.entries.values()) {
      const { definition } = entry;
      if (!definition.persistent) {
        continue;
      }
      const restored = await this.restore(definition);
      if (restored === null) {
        continue;
      }
      entry.state = restored.state;
      for (const subscription of entry.subscriptions) {
        subscription.last = subscription.selector(entry.state);
      }
      if (restored.storedVersion < restored.sliceVersion) {
        migratedWrites.push(this.persistMigrated(
          entry,
          restored,
        ));
      }
    }
    await Promise.all(migratedWrites);
  }

  private async restore(definition: PersistentSlice<unknown>): Promise<RestoredSnapshot | null> {
    const path = this.snapshotPath(definition.name);
    try {
      const stored = await readSnapshot<unknown>(path);
      if (stored === null) {
        return null;
      }
      return restoreSnapshot(
        definition,
        path,
        stored,
      );
    } catch (error) {
      const quarantinePath = await quarantineSnapshot(path);
      this.logger.error(
        {
          slice: definition.name,
          error,
          quarantinePath,
        },
        'snapshot rejected, using initial state',
      );
      return null;
    }
  }

  private async persistMigrated(
    entry: Entry,
    {
      storedVersion,
      sliceVersion,
    }: RestoredSnapshot,
  ): Promise<void> {
    const context = {
      slice: entry.definition.name,
      storedVersion,
      sliceVersion,
    };
    try {
      await keepSnapshotVersion(
        this.snapshotPath(entry.definition.name),
        storedVersion,
      );
    } catch (error) {
      this.logger.error(
        {
          ...context,
          error,
        },
        'failed to copy snapshot before writing its migrated state',
      );
    }
    try {
      await this.write(entry);
      this.logger.info(
        context,
        'snapshot migrated',
      );
    } catch (error) {
      this.logger.error(
        {
          ...context,
          error,
        },
        'failed to write migrated snapshot',
      );
    }
  }

  async flush(): Promise<void> {
    const writes: Promise<void>[] = [];
    for (const entry of this.entries.values()) {
      if (entry.pendingWrite !== null) {
        clearTimeout(entry.pendingWrite);
        entry.pendingWrite = null;
        entry.firstDirtyAt = null;
        if (entry.definition.persistent) {
          writes.push(this.write(entry));
          continue;
        }
      }
      if (entry.inFlightWrite !== null) {
        writes.push(entry.inFlightWrite);
      }
    }
    await Promise.all(writes);
  }

  // Writes of one slice share a temp file, so each waits for the one before it.
  private write(entry: Entry): Promise<void> {
    const write = (entry.inFlightWrite ?? Promise.resolve()).then(() => writeSnapshot(
      this.snapshotPath(entry.definition.name),
      toStored(
        entry.definition,
        entry.state,
      ),
    ));
    const settled = write.catch(() => undefined).then(() => {
      if (entry.inFlightWrite === settled) {
        entry.inFlightWrite = null;
      }
    });
    entry.inFlightWrite = settled;
    return write;
  }

  private handle<S>(name: string): SliceHandle<S> {
    const entry = this.entries.get(name);
    if (!entry) {
      throw new Error(`Slice '${name}' not registered`);
    }
    const readState = (): DeepReadonly<S> => entry.state as DeepReadonly<S>;
    return {
      name,
      get: readState,
      select: <R>(selector: (state: DeepReadonly<S>) => R): R => selector(readState()),
      subscribe: <R>(
        selector: (state: DeepReadonly<S>) => R,
        listener: (next: R, previous: R) => void,
      ): (() => void) => {
        const subscription: Subscription = {
          selector: selector as (state: unknown) => unknown,
          listener: listener as (next: unknown, previous: unknown) => void,
          last: selector(readState()),
        };
        entry.subscriptions.add(subscription);
        return () => {
          entry.subscriptions.delete(subscription);
        };
      },
    };
  }

  private dispatch(
    event: string,
    payload: unknown,
  ): void {
    for (const entry of this.entries.values()) {
      const next = this.reduce(
        entry,
        event,
        payload,
      );
      if (next === entry.state) {
        continue;
      }
      entry.state = next;
      this.notify(entry);
      if (entry.definition.persistent) {
        this.schedulePersist(entry);
      }
    }
  }

  private reduce(
    entry: Entry,
    event: string,
    payload: unknown,
  ): unknown {
    try {
      return entry.definition.reducer(
        entry.state,
        event,
        payload,
      );
    } catch (error) {
      const slice = entry.definition.name;
      this.logger.error(
        {
          slice,
          event,
          error: ensureAppError(
            error,
            {
              name: 'SliceReducerFailedError',
              component: 'store',
              metadata: {
                slice,
                event,
              },
            },
          ),
        },
        'slice reducer threw, state kept',
      );
      return entry.state;
    }
  }

  private notify(entry: Entry): void {
    const snapshot = [...entry.subscriptions];
    for (const subscription of snapshot) {
      try {
        const value = subscription.selector(entry.state);
        if (value === subscription.last) {
          continue;
        }
        const previous = subscription.last;
        subscription.last = value;
        subscription.listener(
          value,
          previous,
        );
      } catch (error) {
        const slice = entry.definition.name;
        this.logger.error(
          {
            slice,
            error: ensureAppError(
              error,
              {
                name: 'SliceSubscriberFailedError',
                component: 'store',
                metadata: { slice },
              },
            ),
          },
          'slice subscriber threw',
        );
      }
    }
  }

  private schedulePersist(entry: Entry): void {
    if (entry.pendingWrite !== null) {
      clearTimeout(entry.pendingWrite);
    }
    if (entry.firstDirtyAt === null) {
      entry.firstDirtyAt = Date.now();
    }
    // Use debounceMs unless the maxDeferredMs cap is sooner.
    const remainingUntilCap = entry.firstDirtyAt + this.maxDeferredMs - Date.now();
    const delay = Math.max(
      0,
      Math.min(
        this.debounceMs,
        remainingUntilCap,
      ),
    );
    entry.pendingWrite = setTimeout(
      () => {
        entry.pendingWrite = null;
        entry.firstDirtyAt = null;
        this.write(entry).catch((error: unknown) => {
          this.logger.error(
            {
              slice: entry.definition.name,
              error,
            },
            'failed to write snapshot',
          );
        });
      },
      delay,
    );
  }

  private snapshotPath(name: string): string {
    return join(
      this.dataDir,
      'state',
      `${name}.json`,
    );
  }
}
