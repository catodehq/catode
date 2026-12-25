import type { z } from '@/core/zod';
import type { outputStateSchema } from './outputsPlugin';

export type OutputState = z.infer<typeof outputStateSchema>;

export type OutputsState = Record<string, OutputState>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'outputs:displayed': {
      output: string;
      channel: string | null;
      env?: Record<string, unknown>;
    };
    'outputs:refreshed': { output: string };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'outputs:display': {
      output: string;
      channel: string | null;
      env?: Record<string, unknown>;
    };
    'outputs:flash': {
      output: string;
      channel: string;
      env?: Record<string, unknown>;
      duration?: string;
      until?: string;
    };
    'outputs:cancel-flash': { output: string };
    'outputs:refresh': { output: string };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface RendererStateMap {
    outputs: OutputsState;
  }
}
