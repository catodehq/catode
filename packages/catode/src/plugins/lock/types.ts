import type { z } from '@/core/zod';
import type { lockStateSchema } from './lockPlugin';

export type LockState = z.infer<typeof lockStateSchema>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'lock:locked': {
      channel?: string;
      variables?: Record<string, unknown>;
    };
    'lock:unlocked': void;
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    lock: {
      args: {
        duration?: string;
        until?: string;
      };
    };
    unlock: { args: Record<string, never> };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface RendererStateMap {
    lock: LockState;
  }
}
