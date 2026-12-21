import { cmd } from '@/core/command';
import type { HttpServer } from '@/core/http';
import type { PluginContext } from '@/core/plugin';
import { z } from '@/core/zod';
import { API_PREFIX } from '@/plugins/rest-api';
import type { WebhooksState } from './types';
import { webhookNameSchema } from './webhooksPlugin';

export function registerWebhooksRestRoutes(
  app: HttpServer,
  context: PluginContext,
): void {
  app.post(
    `${API_PREFIX}/webhooks/:name/trigger`,
    {
      schema: {
        params: z.object({ name: webhookNameSchema }),
      },
    },
    async (
      request,
      reply,
    ) => {
      const { name } = request.params;
      const webhook = context.store.slice<WebhooksState>('webhooks').get()[name];
      if (webhook === undefined) {
        throw context.createError({
          name: 'WebhookNotFoundError',
          message: `Webhook '${name}' not found`,
          metadata: { name },
        });
      }

      if (!webhook.enabled) {
        throw context.createError({
          name: 'WebhookForbiddenError',
          message: `Webhook '${name}' is disabled`,
          metadata: {
            name,
            reason: 'disabled',
          },
        });
      }

      await context.commands.execute(cmd(
        'webhooks:fire',
        { name },
      ));
      reply.code(200);
      return { ok: true };
    },
  );
}
