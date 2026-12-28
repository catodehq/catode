import { currentInstallation } from '@/core/installation';
import type {
  Plugin,
  PluginContext,
} from '@/core/plugin';
import {
  controlService,
  installedServices,
  runningServices,
  serviceHostFor,
  unitName,
} from '@/core/service';
import type { ServiceHost } from '@/core/service';
import { z } from '@/core/zod';
import { nameSchema } from '@/schemas';
import type { RestartResult } from './types';

export const restartSchema = z.object({ service: nameSchema('service name').optional() });

const OWN_SERVICE = 'gateway';

const ownServiceLast = (tools: string[]): string[] => [
  ...tools.filter((tool) => tool !== OWN_SERVICE),
  ...tools.filter((tool) => tool === OWN_SERVICE),
];

export const servicesPlugin: Plugin = {
  name: 'services',

  async onRegister(context) {
    const home = await currentInstallation();
    if (home !== undefined) {
      registerServiceCommands(
        context,
        serviceHostFor(home),
      );
    }
  },
};

export function registerServiceCommands(
  context: PluginContext,
  host: ServiceHost,
): void {
  context.commands.register({
    name: 'services:restart',
    description: 'Restart services of this installation: the one named `service` (`gateway`, `renderer`, `webui`, a plugin\'s), or without it every one that is running. The gateway is restarted last, and its caller gets no answer.',
    schema: restartSchema,
    handler: async ({ service }): Promise<RestartResult> => {
      const tools = service === undefined
        ? ownServiceLast(await runningServices(host))
        : [
            await installedService(
              context,
              host,
              service,
            ),
          ];
      const restarted: string[] = [];
      for (const tool of tools) {
        context.logger.info(
          { service: tool },
          'services: restarting',
        );
        if (!await controlService(
          host,
          tool,
          'restart',
        )) {
          throw context.createError({
            name: 'ServiceRestartFailedError',
            message: `${unitName(tool)} is not running after the restart. See: catode ${tool} logs`,
            metadata: {
              service: tool,
              restarted,
            },
          });
        }
        restarted.push(tool);
      }
      return { restarted };
    },
  });
}

async function installedService(
  context: PluginContext,
  host: ServiceHost,
  service: string,
): Promise<string> {
  const installed = await installedServices(host);
  if (!installed.includes(service)) {
    throw context.createError({
      name: 'ServiceNotFoundError',
      message: installed.length === 0
        ? `This installation has no service '${service}'. It has none installed.`
        : `This installation has no service '${service}'. Installed: ${installed.join(', ')}.`,
      metadata: { service },
    });
  }
  return service;
}
