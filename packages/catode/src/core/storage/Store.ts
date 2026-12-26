import { join } from 'node:path';
import type { EventBus } from '@/core/events';
import type { Logger } from '@/core/logger';
import {
  createError,
  plainMessage,
} from '@/lib/errors';
import {
  restoreSnapshot,
  sliceVersion,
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
  SliceMigration,
} from './types';

type Subscription = {
  selector: (state: unknown) => unknown;
  listener: (next: unknown, previous: unknown) => void;
  last: unknown;
};

type Entry = {
  definition: Slice<unknown>;
  version: number;
  /** Version of the file on disk while it still awaits its copy and the write of the migrated state. */
  migratedFrom: number | null;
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

function readMigrations(definition: { name: string }): readonly SliceMigration[] | undefined {
  const migrations: unknown = 'migrations' in definition ? definition.migrations : undefined;
  if (migrations === undefined) {
    return undefined;
  }
  if (!Array.isArray(migrations) || migrations.some((migration) => typeof migration !== 'function')) {
    throw createError({
      name: 'SliceMigrationsInvalidError',
      component: 'store',
      message: `Slice '${definition.name}' must declare 'migrations' as an array of functions`,
      metadata: { slice: definition.name },
    });
  }
  return migrations as SliceMigration[];
}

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
    this.entries.set(
      definition.name,
      {
        definition: definition as Slice<unknown>,
        version: sliceVersion(readMigrations(definition)),
        migratedFrom: null,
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
      if (restored.storedVersion < entry.version) {
        await this.persistMigrated(
          entry,
          restored.storedVersion,
        );
      }
    }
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
        `snapshot rejected, using initial state: ${plainMessage(error)}`,
      );
      return null;
    }
  }

  private async persistMigrated(
    entry: Entry,
    storedVersion: number,
  ): Promise<void> {
    const context = {
      slice: entry.definition.name,
      storedVersion,
      version: entry.version,
    };
    entry.migratedFrom = storedVersion;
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
    const path = this.snapshotPath(entry.definition.name);
    const write = (entry.inFlightWrite ?? Promise.resolve()).then(async () => {
      if (entry.migratedFrom !== null) {
        await keepSnapshotVersion(
          path,
          entry.migratedFrom,
        );
        entry.migratedFrom = null;
      }
      await writeSnapshot(
        path,
        toStored(
          entry.version,
          entry.state,
        ),
      );
    });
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
      const next = entry.definition.reducer(
        entry.state,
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

  private notify(entry: Entry): void {
    const snapshot = [...entry.subscriptions];
    for (const subscription of snapshot) {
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
