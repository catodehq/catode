import type { Plugin } from '@/core/plugin';
import { z } from '@/core/zod';
import {
  durationMs,
  intervalSchema,
  rendererNameSchema,
} from '@/schemas';
import { rendererBridgeConfigSchema } from './configSchema';
import type { RendererBridgeConfig } from './types';

export const restartRenderersSchema = z.object({ renderer: rendererNameSchema.optional() });

const IDENTIFY_DEFAULT_MS = 30_000;

export const identifyRenderersSchema = z.object({
  renderer: rendererNameSchema.optional(),
  duration: intervalSchema.optional(),
});

export const rendererBridgePlugin: Plugin<RendererBridgeConfig> = {
  name: 'renderer-bridge',
  configSchema: rendererBridgeConfigSchema,
  dependencies: ['addresses'],

  onRegister(context) {
    if (context.config.enabled === false) {
      return;
    }
    context.commands.register({
      name: 'renderer-bridge:restart-renderers',
      description: 'Ask connected renderers to restart: the one named `renderer`, or every one without it. A renderer exits and is started again by whatever runs it (its service). Fire-and-forget.',
      schema: restartRenderersSchema,
      handler: ({ renderer }) => {
        context.bus.emit(
          'renderer-bridge:restart-requested',
          { renderer },
        );
      },
    });
    context.commands.register({
      name: 'renderer-bridge:identify-renderers',
      description: 'Ask connected renderers to show their splash for `duration` (30 seconds without it): the one named `renderer`, or every one without it. The splash says which renderer and gateway this is and where the web UI is. Fire-and-forget.',
      schema: identifyRenderersSchema,
      handler: ({
        renderer,
        duration,
      }) => {
        context.bus.emit(
          'renderer-bridge:identify-requested',
          {
            renderer,
            durationMs: duration === undefined
              ? IDENTIFY_DEFAULT_MS
              : durationMs(duration) ?? IDENTIFY_DEFAULT_MS,
          },
        );
      },
    });
  },

  async onStart(context) {
    if (context.config.enabled === false) {
      context.logger.info('renderer-bridge disabled by config; skipping start');
      return;
    }

    const { startBridge } = await import('./runtime');
    await startBridge(context);
  },
};
