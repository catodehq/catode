import { isDeepStrictEqual } from 'node:util';
import { hasRole } from '@/core/auth';
import type { Role } from '@/core/auth';
import { defineCollection } from '@/core/collection';
import type { Command } from '@/core/command';
import type {
  Plugin,
  PluginContext,
} from '@/core/plugin';
import { createReducer } from '@/core/storage';
import { describeIssues } from '@/core/utils';
import { z } from '@/core/zod';
import { plainMessage } from '@/lib/errors';
import type { AddressesState } from '@/plugins/addresses';
import { nameSchema } from '@/schemas';
import {
  setNewToken,
  tokensOf,
  webhookAddress,
} from './address';
import { registerWebhookRoutes } from './restRoutes';
import type {
  WebhookRunsState,
  WebhooksState,
  WebhookTokensState,
} from './types';

export const webhookNameSchema = nameSchema('webhook name');

const webhookCommandSchema = z.record(
  z.string(),
  z.unknown(),
);

export const webhookSchema = z.object({
  name: webhookNameSchema.meta({
    title: 'Name',
    examples: ['doorbell'],
  }),
  description: z.string().max(256)
    .meta({ title: 'Description' })
    .optional(),
  enabled: z.boolean().meta({
    title: 'Enabled',
    description: 'Whether HTTP requests can trigger the webhook',
  })
    .default(true),
  command: webhookCommandSchema.meta({
    title: 'Command',
    description: 'The command to run, with its arguments',
    examples: [{ 'outputs:refresh': { output: 'main' } }],
  }),
});

export const webhooks = defineCollection({
  name: 'webhooks',
  noun: 'webhook',
  key: 'name',
  schema: webhookSchema,
  description: 'Webhooks',
  actions: {
    trigger: 'webhooks:trigger',
    'replace-token': 'webhooks:replace-token',
  },
  computed: { address: 'webhooks:address' },
  page: {
    label: 'Webhooks',
    icon: 'webhook',
    text: 'description',
    badges: ['enabled'],
  },
});

function giveEachWebhookAToken(
  context: PluginContext,
  state: WebhooksState,
): void {
  const tokens = tokensOf(context);
  for (const name of Object.keys(state)) {
    if (tokens[name] === undefined) {
      setNewToken(
        context,
        name,
      );
    }
  }
}

export const webhooksPlugin: Plugin = {
  name: 'webhooks',
  dependencies: ['addresses'],
  resources: [webhooks.resource],
  httpRoutes: registerWebhookRoutes,

  onRegister(context) {
    context.store.register<WebhookTokensState>({
      name: 'webhook-tokens',
      initialState: {},
      persistent: true,
      stateSchema: z.record(
        webhookNameSchema,
        z.string().min(1),
      ),
      reducer: createReducer<WebhookTokensState>({
        'webhooks:token-set': (
          state,
          {
            name,
            token,
          },
        ) => {
          state[name] = token;
        },
        'webhooks:deleted': (
          state,
          { name },
        ) => {
          delete state[name];
        },
      }),
    });

    context.store.register<WebhookRunsState>({
      name: 'webhook-runs',
      initialState: {},
      persistent: false,
      reducer: createReducer<WebhookRunsState>({
        'webhooks:fire-completed': (
          state,
          {
            name,
            startedAt,
            finishedAt,
          },
        ) => {
          state[name] = {
            name,
            status: 'success',
            startedAt,
            finishedAt,
          };
        },
        'webhooks:fire-errored': (
          state,
          {
            name,
            startedAt,
            finishedAt,
            message,
          },
        ) => {
          state[name] = {
            name,
            status: 'error',
            startedAt,
            finishedAt,
            error: { message },
          };
        },
        'webhooks:deleted': (
          state,
          { name },
        ) => {
          delete state[name];
        },
      }),
    });

    const webhookCeiling = (): Role => context.commands.getRequiredRole('webhooks:create');
    const assertCommandWithinCeiling = (
      command: Command,
      name: string,
    ): void => {
      const ceiling = webhookCeiling();
      const key = Object.keys(command)[0];
      if (key === undefined) {
        return;
      }
      const required = context.commands.getRequiredRole(key);
      if (!hasRole(
        ceiling,
        required,
      )) {
        throw context.createError({
          kind: 'forbidden',
          name: 'WebhookCommandRoleExceededError',
          message: `Webhook command '${key}' requires role '${required}', above the '${ceiling}' ceiling — admin-only commands can't run from a webhook.`,
          metadata: {
            name,
            command: key,
          },
        });
      }
    };

    const assertCommandValid = (
      command: Command,
      name: string,
    ): void => {
      const result = z.object({ command: context.commands.envelopeSchema() }).safeParse({ command });
      if (!result.success) {
        throw context.createError({
          kind: 'invalid',
          name: 'WebhookCommandInvalidError',
          message: `Invalid command for webhook '${name}': ${describeIssues(result.error)}`,
          cause: result.error,
          metadata: { name },
        });
      }
    };

    const {
      slice,
      get,
      require,
    } = webhooks.register(
      context,
      {
        beforeSave: (
          webhook,
          previous,
        ) => {
          assertCommandWithinCeiling(
            webhook.command,
            webhook.name,
          );
          if (!isDeepStrictEqual(
            webhook.command,
            previous?.command,
          )) {
            assertCommandValid(
              webhook.command,
              webhook.name,
            );
          }
        },
      },
    );

    context.onCleanup(slice.subscribe(
      (state) => state,
      (state) => giveEachWebhookAToken(
        context,
        state,
      ),
    ));

    context.queries.register({
      name: 'webhooks:address',
      description: 'The URL an outside service sends a POST request to, to trigger the webhook. It holds the webhook\'s token: whoever has it can trigger the webhook.',
      slices: [
        'webhook-tokens',
        'addresses',
      ],
      readRole: 'operator',
      schema: z.object({ name: webhookNameSchema }),
      select: (
        state: {
          'webhook-tokens': WebhookTokensState;
          addresses: AddressesState;
        },
        { name },
      ) => webhookAddress(
        state['webhook-tokens'],
        state.addresses,
        name,
      ),
    });

    context.commands.register({
      name: 'webhooks:replace-token',
      description: 'Give a webhook a new token. Its address changes, and the one it had stops working. Answers with the new address.',
      schema: z.object({ name: webhookNameSchema }),
      handler: ({ name }) => {
        require(name);
        setNewToken(
          context,
          name,
        );
        return context.queries.read(
          'webhooks:address',
          { name },
        );
      },
    });

    context.commands.register({
      name: 'webhooks:enable',
      description: 'Enable a webhook',
      schema: z.object({ name: webhookNameSchema }),
      handler: async ({ name }) => {
        const existing = require(name);
        if (existing.enabled) {
          return;
        }
        await context.commands.execute(
          'webhooks:update',
          {
            name,
            patch: { enabled: true },
          },
        );
      },
    });

    context.commands.register({
      name: 'webhooks:disable',
      description: 'Disable a webhook',
      schema: z.object({ name: webhookNameSchema }),
      handler: async ({ name }) => {
        const existing = require(name);
        if (!existing.enabled) {
          return;
        }
        await context.commands.execute(
          'webhooks:update',
          {
            name,
            patch: { enabled: false },
          },
        );
      },
    });

    context.commands.register({
      name: 'webhooks:trigger',
      description: 'Run the command of a webhook. Fails if the webhook is disabled.',
      schema: z.object({ name: webhookNameSchema }),
      handler: async ({ name }) => {
        const webhook = require(name);
        if (!webhook.enabled) {
          throw context.createError({
            kind: 'forbidden',
            name: 'WebhookForbiddenError',
            message: `Webhook '${name}' is disabled`,
            metadata: {
              name,
              reason: 'disabled',
            },
          });
        }
        await context.commands.execute(
          'webhooks:fire',
          { name },
        );
      },
    });

    context.commands.register({
      name: 'webhooks:fire',
      description: 'Run the command of a webhook, even if the webhook is disabled',
      schema: z.object({ name: webhookNameSchema }),
      handler: async ({ name }) => {
        const webhook = get(name);
        if (webhook === undefined) {
          return; // deleted between trigger and fire — drop silently
        }
        const startedAt = Date.now();
        try {
          await context.commands.execute(
            webhook.command,
            { maxRole: webhookCeiling() },
          );
          context.bus.emit(
            'webhooks:fire-completed',
            {
              name,
              startedAt,
              finishedAt: Date.now(),
            },
          );
        } catch (error) {
          const message = plainMessage(error);
          context.logger.error(
            {
              error,
              name,
              command: webhook.command,
            },
            'webhook command threw',
          );
          context.bus.emit(
            'webhooks:fire-errored',
            {
              name,
              startedAt,
              finishedAt: Date.now(),
              message,
            },
          );
        }
      },
    });
  },

  onStart(context) {
    giveEachWebhookAToken(
      context,
      context.store.slice<WebhooksState>('webhooks').get(),
    );
  },
};
