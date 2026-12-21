import { cmd } from '@/core/command';
import type { HttpServer } from '@/core/http';
import type { PluginContext } from '@/core/plugin';
import { z } from '@/core/zod';
import { API_PREFIX } from '@/plugins/rest-api';
import { certNameSchema } from './certsPlugin';
import type { CertsState } from './types';

const importBodySchema = z.object({
  name: certNameSchema,
  url: z.url(),
  replace: z.boolean().optional(),
});

export function registerCertsRestRoutes(
  app: HttpServer,
  context: PluginContext,
): void {
  app.post(
    `${API_PREFIX}/certs/import`,
    {
      schema: { body: importBodySchema },
    },
    async (
      request,
      reply,
    ) => {
      await context.commands.execute(cmd(
        'certs:import',
        request.body,
      ));
      reply.code(201);
      return context.store.slice<CertsState>('certs').get()[request.body.name];
    },
  );
}
