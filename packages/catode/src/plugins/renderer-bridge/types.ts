import type { z } from '@/core/zod';
import type { rendererBridgeConfigSchema } from './configSchema';
import type {
  identifyRenderersSchema,
  restartRenderersSchema,
} from './rendererBridgePlugin';

export type RendererBridgeConfig = z.infer<typeof rendererBridgeConfigSchema>;

/** Keyed by slice name. Which slices appear is decided by each plugin's `rendererSlices`. */
export type StateSyncPayload = Record<string, unknown>;

export type WSMessage<P = StateSyncPayload>
  = | { type: 'state_sync';
    payload: P; }
    | { type: 'refresh';
      payload: { output: string }; }
      | { type: 'screenshot:capture' }
      | { type: 'restart';
        payload: RendererTarget; }
        | { type: 'identify';
          payload: IdentifyRequest; };

/** Without `renderer`: every renderer. */
export type RendererTarget = { renderer?: string | undefined };

export type IdentifyRequest = RendererTarget & { durationMs: number };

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
    'renderer-bridge:restart-requested': RendererTarget;
    'renderer-bridge:identify-requested': IdentifyRequest;
    'screenshots:received': {
      renderer: string;
      /** base64-encoded PNG */
      png: string;
    };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'renderer-bridge:restart-renderers': { args: z.input<typeof restartRenderersSchema> };
    'renderer-bridge:identify-renderers': { args: z.input<typeof identifyRenderersSchema> };
  }
}
