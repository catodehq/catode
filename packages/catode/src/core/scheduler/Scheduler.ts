import { z } from 'zod';
import type { CommandRegistry } from '@/core/command';
import type { EventBus } from '@/core/events';
import type { Logger } from '@/core/logger';
import { createReducer } from '@/core/storage';
import type {
  SliceHandle,
  Store,
} from '@/core/storage';
import type {
  ScheduleOnceOptions,
  ScheduledTimer,
  SchedulerApi,
  SchedulerState,
} from './types';

const SLICE_NAME = 'scheduler';

const schedulerStateSchema = z.record(
  z.string(),
  z.object({
    command: z.record(
      z.string(),
      z.unknown(),
    ),
    fireAt: z.number(),
    persistence: z.enum([
      'memory',
      'persistent',
      'catchup',
    ]),
  }),
);

export type SchedulerOptions = {
  bus: EventBus;
  store: Store;
  commands: CommandRegistry;
  logger: Logger;
};

export class Scheduler implements SchedulerApi {
  private readonly bus: EventBus;
  private readonly commands: CommandRegistry;
  private readonly logger: Logger;
  private readonly slice: SliceHandle<SchedulerState>;
  private readonly timers = new Map<string, NodeJS.Timeout>();

  constructor(options: SchedulerOptions) {
    this.bus = options.bus;
    this.commands = options.commands;
    this.logger = options.logger;
    this.slice = options.store.register<SchedulerState>({
      name: SLICE_NAME,
      initialState: {},
      persistent: true,
      stateSchema: schedulerStateSchema,
      reducer: createReducer<SchedulerState>({
        'scheduler:scheduled': (
          state,
          {
            id,
            command,
            fireAt,
            persistence,
          },
        ) => {
          state[id] = {
            command,
            fireAt,
            persistence,
          };
        },
        'scheduler:fired': (
          state,
          { id },
        ) => {
          delete state[id];
        },
        'scheduler:cancelled': (
          state,
          { id },
        ) => {
          delete state[id];
        },
      }),
    });
  }

  scheduleOnce({
    id,
    delayMs,
    command,
    persistence = 'memory',
  }: ScheduleOnceOptions): void {
    this.clearTimer(id);

    const fireAt = Date.now() + delayMs;
    this.bus.emit(
      'scheduler:scheduled',
      {
        id,
        command,
        fireAt,
        persistence,
      },
    );
    this.armTimer(
      id,
      delayMs,
    );
  }

  cancel(id: string): void {
    const had = this.timers.has(id);
    this.clearTimer(id);
    // Also emit when a slice entry exists but no live timer (e.g. after rehydrate).
    if (had || this.slice.get()[id] !== undefined) {
      this.bus.emit(
        'scheduler:cancelled',
        { id },
      );
    }
  }

  has(id: string): boolean {
    return this.timers.has(id);
  }

  /** The scheduler as one plugin sees it: its timer ids are its own, stored as `<plugin>:<id>`. */
  forPlugin(plugin: string): SchedulerApi {
    const timerId = (id: string): string => `${plugin}:${id}`;
    return {
      scheduleOnce: (options) => {
        this.scheduleOnce({
          ...options,
          id: timerId(options.id),
        });
      },
      cancel: (id) => {
        this.cancel(timerId(id));
      },
      has: (id) => this.has(timerId(id)),
    };
  }

  stop(): void {
    for (const handle of this.timers.values()) {
      clearTimeout(handle);
    }
    this.timers.clear();
  }

  rehydrate(): void {
    const now = Date.now();
    const entries = this.slice.get();
    for (const [
      id,
      entry,
    ] of Object.entries(entries)) {
      this.rehydrateEntry(
        id,
        entry,
        now,
      );
    }
  }

  registerCommands(commands: CommandRegistry): void {
    commands.register({
      name: 'scheduler:cancel',
      description: 'Cancel a timer',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ id }) => {
        this.cancel(id);
      },
    });
  }

  private rehydrateEntry(
    id: string,
    entry: ScheduledTimer,
    now: number,
  ): void {
    if (entry.persistence === 'memory') {
      this.bus.emit(
        'scheduler:cancelled',
        { id },
      );
      return;
    }

    const remaining = entry.fireAt - now;
    if (remaining > 0) {
      this.armTimer(
        id,
        remaining,
      );
      return;
    }

    if (entry.persistence === 'catchup') {
      this.fire(id);
      return;
    }
    this.bus.emit(
      'scheduler:cancelled',
      { id },
    );
  }

  private armTimer(
    id: string,
    delayMs: number,
  ): void {
    const handle = setTimeout(
      () => this.fire(id),
      Math.max(
        0,
        delayMs,
      ),
    );
    this.timers.set(
      id,
      handle,
    );
  }

  private clearTimer(id: string): void {
    const handle = this.timers.get(id);
    if (handle !== undefined) {
      clearTimeout(handle);
      this.timers.delete(id);
    }
  }

  private fire(id: string): void {
    this.timers.delete(id);
    const entry = this.slice.get()[id];
    if (entry === undefined) {
      // Cancelled in the same tick the timer fired — defensive guard.
      return;
    }
    this.bus.emit(
      'scheduler:fired',
      { id },
    );
    void Promise.resolve(this.commands.execute(entry.command))
      .catch((error: unknown) => {
        this.logger.error(
          {
            error,
            id,
            command: entry.command,
          },
          'scheduled command threw',
        );
      });
  }
}

export type {
  PersistenceMode,
  ScheduleOnceOptions,
  ScheduledCommand,
  ScheduledTimer,
  SchedulerApi,
  SchedulerState,
} from './types';
