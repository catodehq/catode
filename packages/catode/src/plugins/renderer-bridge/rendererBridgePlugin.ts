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
      description: 'Restart the renderer named `renderer`, or all connected renderers if it is not set. The renderer exits and must be started again by its service. The command doesn\'t wait for the restart.',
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
      description: 'Show the start screen on the renderer named `renderer`, or on all connected renderers if it is not set. The start screen contains the names of the renderer and the gateway and the URL of the web UI. It is shown for `duration`, which is 30 seconds by default.',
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
