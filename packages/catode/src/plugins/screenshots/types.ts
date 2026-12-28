import type { z } from '@/core/zod';
import type { screenshotsConfigSchema } from './configSchema';
import type {
  cleanupSchema,
  latestSchema,
  screenshotEntrySchema,
} from './screenshotsPlugin';

export type ScreenshotsConfig = z.infer<typeof screenshotsConfigSchema>;

export type ScreenshotEntry = z.infer<typeof screenshotEntrySchema>;

export type ScreenshotsState = Record<string, ScreenshotEntry[]>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'screenshots:loaded': { byRenderer: ScreenshotsState };
    'screenshots:saved': { entry: ScreenshotEntry };
    'screenshots:pruned': {
      renderer: string;
      kept: ScreenshotEntry[];
    };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'screenshots:capture': { args: Record<string, never> };
    'screenshots:cleanup': { args: z.input<typeof cleanupSchema> };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface QueryMap {
    'screenshots:list': {
      args: Record<string, never>;
      result: ScreenshotEntry[];
    };
    'screenshots:latest-per-renderer': {
      args: Record<string, never>;
      result: ScreenshotEntry[];
    };
    'screenshots:get': {
      args: { id: string };
      result: ScreenshotEntry | undefined;
    };
    'screenshots:latest': {
      args: z.input<typeof latestSchema>;
      result: ScreenshotEntry | undefined;
    };
  }
}
