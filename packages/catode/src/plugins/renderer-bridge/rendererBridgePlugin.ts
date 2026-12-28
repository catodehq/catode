import type { Plugin } from '@/core/plugin';
import { z } from '@/core/zod';
import { rendererNameSchema } from '@/schemas';
import { rendererBridgeConfigSchema } from './configSchema';
import type { RendererBridgeConfig } from './types';

export const restartRenderersSchema = z.object({ renderer: rendererNameSchema.optional() });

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
