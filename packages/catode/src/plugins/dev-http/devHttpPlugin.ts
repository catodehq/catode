import type { Plugin } from '@/core/plugin';
import { devHttpConfigSchema } from './configSchema';
import type { DevHttpConfig } from './types';

export const devHttpPlugin: Plugin<DevHttpConfig> = {
  name: 'dev-http',
  configSchema: devHttpConfigSchema,
  dependencies: ['addresses'],
  async onStart(context) {
    const config = context.config;
    if (config.enabled === false) {
      context.logger.info('dev-http disabled by config; skipping start');
      return;
    }

    const { buildServer } = await import('./runtime');
    const app = buildServer(context);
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
      'dev-http listening',
    );
    context.methods.addresses.provide(
      context,
      [
        {
          name: 'introspection',
          title: 'Developer HTTP',
          protocol: 'http',
          host: config.host,
          port: config.port,
        },
      ],
    );
  },
};
