import type { Plugin } from '@/core/plugin';
import { restApiConfigSchema } from './configSchema';
import { queryTool } from './queryTool';
import type { RestApiConfig } from './types';

export const restApiPlugin: Plugin<RestApiConfig> = {
  name: 'rest-api',
  configSchema: restApiConfigSchema,
  tools: [queryTool],

  async onStart(context) {
    const config = context.config;
    if (config.enabled === false) {
      context.logger.info('rest-api disabled by config; skipping start');
      return;
    }

    const { buildServer } = await import('./runtime');
    const app = await buildServer(
      context,
      config,
    );
    // Registered before listening: a failed listen must still close what buildServer started.
    context.onCleanup(async () => {
      await app.close();
    });
    await app.listen({
      host: config.host,
      port: config.port,
    });
    context.logger.info(
      {
        host: config.host,
        port: config.port,
      },
      'rest-api listening',
    );
    context.bus.emit(
      'rest-api:started',
      {
        host: config.host,
        port: config.port,
      },
    );
  },
};
