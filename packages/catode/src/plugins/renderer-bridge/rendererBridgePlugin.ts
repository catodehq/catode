import type { Plugin } from '@/core/plugin';
import { rendererBridgeConfigSchema } from './configSchema';
import type { RendererBridgeConfig } from './types';

export const rendererBridgePlugin: Plugin<RendererBridgeConfig> = {
  name: 'renderer-bridge',
  configSchema: rendererBridgeConfigSchema,

  async onStart(context) {
    if (context.config.enabled === false) {
      context.logger.info('renderer-bridge disabled by config; skipping start');
      return;
    }

    const { startBridge } = await import('./runtime');
    await startBridge(context);
  },
};
