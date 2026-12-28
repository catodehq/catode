import type { Plugin } from '@/core/plugin';
import { API_PREFIX } from './apiPrefix';
import { commandTool } from './commandTool';
import { restApiConfigSchema } from './configSchema';
import { queryTool } from './queryTool';
import type { RestApiConfig } from './types';

export const restApiPlugin: Plugin<RestApiConfig> = {
  name: 'rest-api',
  configSchema: restApiConfigSchema,
  dependencies: ['addresses'],
  tools: [
    commandTool,
    queryTool,
  ],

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
    context.methods.addresses.provide(
      context,
      [
        {
          name: 'api',
          title: 'REST API',
          protocol: 'http',
          host: config.host,
          port: config.port,
          path: API_PREFIX,
        },
      ],
    );
  },
};
