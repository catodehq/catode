import type { z } from '@/core/zod';
import type { screenStateSchema } from './screensPlugin';

export type ScreenState = z.infer<typeof screenStateSchema>;

export type ScreensState = Record<string, ScreenState>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'screens:displayed': {
      screen: string;
      channel: string | null;
      env?: Record<string, unknown>;
    };
    'screens:refreshed': { screen: string };
  }
}

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'screens:display': {
      screen: string;
      channel: string | null;
      env?: Record<string, unknown>;
    };
    'screens:flash': {
      screen: string;
      channel: string;
      env?: Record<string, unknown>;
      duration?: string;
      until?: string;
    };
    'screens:cancel-flash': { screen: string };
    'screens:refresh': { screen: string };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface RendererStateMap {
    screens: ScreensState;
  }
}
