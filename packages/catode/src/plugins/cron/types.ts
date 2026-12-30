import type {
  CollectionCommands,
  CollectionEvents,
} from '@/core/collection';
import type { z } from '@/core/zod';
import type {
  crons,
  cronSchema,
} from './cronPlugin';

export type Cron = z.infer<typeof cronSchema>;

export type CronsState = Record<string, Cron>;

export type CronInput = z.input<typeof cronSchema>;

export type CronPatch = z.input<typeof crons.patchSchema>;

export type CronRun = {
  name: string;
  status: 'success' | 'error';
  startedAt: number;
  finishedAt: number;
  error?: {
    message: string;
  };
};

export type CronRunsState = Record<string, CronRun>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap extends CollectionEvents<typeof crons> {
    'cron:fire-completed': {
      name: string;
      startedAt: number;
      finishedAt: number;
    };
    'cron:fire-errored': {
      name: string;
      startedAt: number;
      finishedAt: number;
      message: string;
    };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap extends CollectionCommands<typeof crons> {
    'cron:enable': { args: { name: string } };
    'cron:disable': { args: { name: string } };
    'cron:fire': { args: { name: string } };
  }
}
