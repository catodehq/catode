import type { Command } from '@/core/command';
import type {
  CommandArgs,
  CommandMap,
} from '@catode/catode/wire';

export type ScheduledCommand = Command;

/**
 * - `memory`: dropped on restart.
 * - `persistent`: re-armed if fireAt is future; silently dropped if missed.
 * - `catchup`: like `persistent`, but fires immediately if missed.
 */
export type PersistenceMode = 'memory' | 'persistent' | 'catchup';

export type TimerOptions = {
  /** A timer with this id that is still waiting is replaced. On `context.scheduler` the id belongs to the plugin: another plugin's timer with the same id is a different timer. */
  id: string;
  delayMs: number;
  persistence?: PersistenceMode;
};

/** A timer and the command it runs when it is due: the command's name, and its args, which may be left out when every field of them may. */
export type ScheduleOnceOptions<K extends keyof CommandMap> = TimerOptions & { command: K } & (
  Record<string, never> extends CommandArgs<K>
    ? { args?: CommandArgs<K> }
    : { args: CommandArgs<K> }
);

/** The same for a command whose name is only known at run time. */
export type ScheduleOnceByNameOptions<N extends string> = TimerOptions & {
  command: string extends N ? N : never;
  args?: Record<string, unknown>;
};

export type ScheduledTimer = {
  command: ScheduledCommand;
  /** Absolute epoch-ms at which the timer fires. */
  fireAt: number;
  persistence: PersistenceMode;
};

export type SchedulerState = Record<string, ScheduledTimer>;

export type SchedulerApi = {
  scheduleOnce: {
    <N extends string>(options: ScheduleOnceByNameOptions<N>): void;
    <K extends keyof CommandMap>(options: ScheduleOnceOptions<K>): void;
  };
  cancel(id: string): void;
  has(id: string): boolean;
};

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'scheduler:scheduled': {
      id: string;
      command: ScheduledCommand;
      fireAt: number;
      persistence: PersistenceMode;
    };
    'scheduler:fired': { id: string };
    'scheduler:cancelled': { id: string };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'scheduler:cancel': { args: { id: string } };
  }
}
