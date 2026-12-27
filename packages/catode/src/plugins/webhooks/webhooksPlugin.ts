import { hasRole } from '@/core/auth';
import type { Role } from '@/core/auth';
import { cmd } from '@/core/command';
import type { Command } from '@/core/command';
import {
  applyPatch,
  patchSchema,
} from '@/core/patch';
import type { Plugin } from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { describeIssues } from '@/core/utils';
import { z } from '@/core/zod';
import { plainMessage } from '@/lib/errors';
import type {
  WebhookRunsState,
  WebhooksState,
} from './types';

export const webhookNameSchema = z
  .string()
  .min(1)
  .max(256)
  .regex(
    /^[a-zA-Z0-9](?:[a-zA-Z0-9_-]*[a-zA-Z0-9])?$/,
    'webhook name must be alphanumeric, with `-` or `_` allowed in the middle',
  );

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
    description: 'A disabled webhook refuses its trigger',
  })
    .default(true),
  command: webhookCommandSchema.meta({
    title: 'Command',
    description: 'One command with its arguments, run at every trigger',
    examples: [{ 'outputs:refresh': { output: 'main' } }],
  }),
});

export const webhookPatchSchema = patchSchema(
  webhookSchema,
  'name',
);

export const webhooksResource: ResourceDescriptor = {
  name: 'webhooks',
  slice: 'webhooks',
  key: 'name',
  description: 'HTTP-triggered command webhooks',
  keySchema: webhookNameSchema,
  commands: {
    create: 'webhooks:create',
    update: 'webhooks:update',
    delete: 'webhooks:delete',
  },
  bodySchema: {
    create: webhookSchema,
    update: webhookPatchSchema,
  },
  actions: { trigger: 'webhooks:trigger' },
  page: {
    label: 'Webhooks',
    noun: 'webhook',
    icon: 'webhook',
    text: 'description',
    badges: ['enabled'],
  },
};

export const webhooksPlugin: Plugin = {
  name: 'webhooks',
  resources: [webhooksResource],

  onRegister(context) {
    const slice = context.store.register<WebhooksState>({
      name: 'webhooks',
      initialState: {},
      persistent: true,
      stateSchema: z.record(
        z.string(),
        webhookSchema,
      ),
      reducer: createReducer<WebhooksState>({
        'webhooks:created': (
          state,
          webhook,
        ) => {
          state[webhook.name] = webhook;
        },
        'webhooks:updated': (
          state,
          webhook,
        ) => {
          state[webhook.name] = webhook;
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

    const notFoundError = (name: string) => context.createError({
      name: 'WebhookNotFoundError',
      message: `Webhook '${name}' not found`,
      metadata: { name },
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
          name: 'WebhookCommandInvalidError',
          message: `Invalid command for webhook '${name}': ${describeIssues(result.error)}`,
          cause: result.error,
          metadata: { name },
        });
      }
    };

    context.commands.register({
      name: 'webhooks:create',
      description: 'Create an HTTP-triggered webhook',
      schema: webhookSchema,
      handler: (webhook) => {
        if (slice.get()[webhook.name] !== undefined) {
          throw context.createError({
            name: 'WebhookAlreadyExistsError',
            message: `Webhook '${webhook.name}' already exists`,
            metadata: { name: webhook.name },
          });
        }
        assertCommandWithinCeiling(
          webhook.command,
          webhook.name,
        );
        assertCommandValid(
          webhook.command,
          webhook.name,
        );
        context.bus.emit(
          'webhooks:created',
          webhook,
        );
      },
    });

    context.commands.register({
      name: 'webhooks:update',
      description: 'Update a webhook by name (patch; name itself is immutable)',
      schema: z.object({
        name: webhookNameSchema,
        patch: webhookPatchSchema,
      }),
      handler: ({
        name,
        patch,
      }) => {
        const existing = slice.get()[name];
        if (!existing) {
          throw notFoundError(name);
        }
        const merged = webhookSchema.parse(applyPatch(
          existing,
          patch,
        ));
        assertCommandWithinCeiling(
          merged.command,
          name,
        );
        if (patch.command !== undefined) {
          assertCommandValid(
            merged.command,
            name,
          );
        }
        context.bus.emit(
          'webhooks:updated',
          merged,
        );
      },
    });

    context.commands.register({
      name: 'webhooks:delete',
      description: 'Delete a webhook',
      schema: z.object({ name: webhookNameSchema }),
      handler: ({ name }) => {
        if (slice.get()[name] === undefined) {
          throw notFoundError(name);
        }
        context.bus.emit(
          'webhooks:deleted',
          { name },
        );
      },
    });

    context.commands.register({
      name: 'webhooks:enable',
      description: 'Enable a webhook (no-op if already enabled)',
      schema: z.object({ name: webhookNameSchema }),
      handler: async ({ name }) => {
        const existing = slice.get()[name];
        if (!existing) {
          throw notFoundError(name);
        }
        if (existing.enabled) {
          return;
        }
        await context.commands.execute(cmd(
          'webhooks:update',
          {
            name,
            patch: { enabled: true },
          },
        ));
      },
    });

    context.commands.register({
      name: 'webhooks:disable',
      description: 'Disable a webhook (no-op if already disabled)',
      schema: z.object({ name: webhookNameSchema }),
      handler: async ({ name }) => {
        const existing = slice.get()[name];
        if (!existing) {
          throw notFoundError(name);
        }
        if (!existing.enabled) {
          return;
        }
        await context.commands.execute(cmd(
          'webhooks:update',
          {
            name,
            patch: { enabled: false },
          },
        ));
      },
    });

    context.commands.register({
      name: 'webhooks:trigger',
      description: 'Run the webhook\'s command, unless the webhook is disabled',
      schema: z.object({ name: webhookNameSchema }),
      handler: async ({ name }) => {
        const webhook = slice.get()[name];
        if (webhook === undefined) {
          throw notFoundError(name);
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
      },
    });

    context.commands.register({
      name: 'webhooks:fire',
      description: 'Run the webhook\'s command, also when the webhook is disabled',
      schema: z.object({ name: webhookNameSchema }),
      handler: async ({ name }) => {
        const webhook = slice.get()[name];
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
};
