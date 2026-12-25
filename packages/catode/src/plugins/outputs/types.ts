import type { z } from '@/core/zod';
import type {
  displaySchema,
  flashSchema,
  outputStateSchema,
} from './outputsPlugin';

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
    'outputs:display': z.input<typeof displaySchema>;
    'outputs:flash': z.input<typeof flashSchema>;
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
