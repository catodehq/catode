import type { z } from '@/core/zod';
import type { rendererBridgeConfigSchema } from './configSchema';

export type RendererBridgeConfig = z.infer<typeof rendererBridgeConfigSchema>;

/** Keyed by slice name. Which slices appear is decided by each plugin's `rendererSlices`. */
export type StateSyncPayload = Record<string, unknown>;

export type WSMessage<P = StateSyncPayload>
  = | { type: 'state_sync';
    payload: P; }
    | { type: 'refresh';
      payload: { screen: string }; }
      | { type: 'screenshot:capture' };

export type WSClientMessage = {
  type: 'screenshot';
  payload: {
    renderer: string;
    /** base64-encoded PNG */
    png: string;
  };
};

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'screenshots:requested': Record<string, never>;
    'screenshots:received': {
      renderer: string;
      /** base64-encoded PNG */
      png: string;
    };
  }
}
