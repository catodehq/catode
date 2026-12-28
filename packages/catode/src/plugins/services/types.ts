import type { z } from '@/core/zod';
import type { restartSchema } from './servicesPlugin';

export type RestartResult = { restarted: string[] };

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'services:restart': {
      args: z.input<typeof restartSchema>;
      result: RestartResult;
    };
  }
}
