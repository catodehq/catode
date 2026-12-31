import { z } from 'zod';
import { commandFrom } from '@/core/command';
import type { CommandRegistry } from '@/core/command';
import type { EventBus } from '@/core/events';
import type { Logger } from '@/core/logger';
import { createReducer } from '@/core/storage';
import type {
  SliceHandle,
  Store,
} from '@/core/storage';
import { setTimeoutAt } from '@/core/utils';
import type { CommandMap } from '@catode/catode/wire';
import type {
  ScheduleOnceByNameOptions,
  ScheduleOnceOptions,
  ScheduledTimer,
  SchedulerApi,
  SchedulerState,
  TimerOptions,
} from './types';

type Timer = TimerOptions & {
  command: string;
  args?: unknown;
};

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
  private readonly timers = new Map<string, () => void>();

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

  scheduleOnce<N extends string>(options: ScheduleOnceByNameOptions<N>): void;
  scheduleOnce<K extends keyof CommandMap>(options: ScheduleOnceOptions<K>): void;
  scheduleOnce(timer: Timer): void {
    this.schedule(timer);
  }

  private schedule({
    id,
    delayMs,
    command,
    args,
    persistence = 'memory',
  }: Timer): void {
    this.clearTimer(id);

    const fireAt = Date.now() + delayMs;
    this.bus.emit(
      'scheduler:scheduled',
      {
        id,
        command: commandFrom(
          command,
          args,
        ),
        fireAt,
        persistence,
      },
    );
    this.armTimer(
      id,
      fireAt,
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
      scheduleOnce: ((options: Timer) => {
        this.schedule({
          ...options,
          id: timerId(options.id),
        });
      }) as SchedulerApi['scheduleOnce'],
      cancel: (id) => {
        this.cancel(timerId(id));
      },
      has: (id) => this.has(timerId(id)),
    };
  }

  stop(): void {
    for (const clear of this.timers.values()) {
      clear();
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

    if (entry.fireAt > now) {
      this.armTimer(
        id,
        entry.fireAt,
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
    fireAt: number,
  ): void {
    this.timers.set(
      id,
      setTimeoutAt(
        fireAt,
        () => this.fire(id),
      ),
    );
  }

  private clearTimer(id: string): void {
    this.timers.get(id)?.();
    this.timers.delete(id);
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
