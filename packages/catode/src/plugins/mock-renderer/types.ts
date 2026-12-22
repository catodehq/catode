import type { z } from '@/core/zod';
import type { StateSyncPayload } from '@/wire';
import type { mockRendererConfigSchema } from './configSchema';

export type MockRendererConfig = z.infer<typeof mockRendererConfigSchema>;

export type MockRendererState = {
  connected: boolean;
  stateSyncCount: number;
  refreshCount: number;
  lastStateSync: StateSyncPayload | null;
  lastRefreshOutput: string | null;
};

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'mock-renderer:connected': void;
    'mock-renderer:disconnected': void;
    'mock-renderer:state-synced': StateSyncPayload;
    'mock-renderer:refresh-received': { output: string };
  }
}
