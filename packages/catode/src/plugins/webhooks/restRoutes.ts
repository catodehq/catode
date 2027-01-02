import { ignoreRequestBodies } from '@/core/http';
import type { HttpServer } from '@/core/http';
import type { PluginContext } from '@/core/plugin';
import { z } from '@/core/zod';
import {
  isTokenOf,
  tokenPath,
  tokensOf,
} from './address';

const paramsSchema = z.object({
  name: z.string(),
  token: z.string(),
});

/**
 * The address an outside service calls. The token in it is what allows the call, so the route asks for no
 * role, and a name no webhook has answers like a token that is not the webhook's.
 */
export function registerWebhookRoutes(
  app: HttpServer,
  context: PluginContext,
): void {
  ignoreRequestBodies(app);

  app.post(
    tokenPath(
      ':name',
      ':token',
    ),
    {
      config: { public: true },
      schema: { params: paramsSchema },
    },
    async ({ params }) => {
      if (!isTokenOf(
        tokensOf(context),
        params.name,
        params.token,
      )) {
        throw context.createError({
          kind: 'not-found',
          name: 'WebhookAddressUnknownError',
          message: 'No webhook has this address. The token of a webhook changes when it is replaced',
        });
      }
      await context.commands.execute(
        'webhooks:trigger',
        { name: params.name },
      );
      return { ok: true };
    },
  );
}
