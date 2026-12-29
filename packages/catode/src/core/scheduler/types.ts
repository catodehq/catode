import type { Command } from '@/core/command';

export type ScheduledCommand = Command;

/**
 * - `memory`: dropped on restart.
 * - `persistent`: re-armed if fireAt is future; silently dropped if missed.
 * - `catchup`: like `persistent`, but fires immediately if missed.
 */
export type PersistenceMode = 'memory' | 'persistent' | 'catchup';

export type ScheduleOnceOptions = {
  /** A timer with this id that is still waiting is replaced. On `context.scheduler` the id belongs to the plugin: another plugin's timer with the same id is a different timer. */
  id: string;
  delayMs: number;
  command: ScheduledCommand;
  persistence?: PersistenceMode;
};

export type ScheduledTimer = {
  command: ScheduledCommand;
  /** Absolute epoch-ms at which the timer fires. */
  fireAt: number;
  persistence: PersistenceMode;
};

export type SchedulerState = Record<string, ScheduledTimer>;

export type SchedulerApi = {
  scheduleOnce(options: ScheduleOnceOptions): void;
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
