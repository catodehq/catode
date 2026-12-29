import {
  applyPatch,
  patchSchema,
} from '@/core/patch';
import type {
  Plugin,
  PluginContext,
} from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import { channelDefinitionSchema } from '@/plugins/channels';
import { channelNameSchema } from '@/schemas';
import type {
  ManagedChannel,
  ManagedChannelsState,
} from './types';

export const managedChannelSchema = channelDefinitionSchema.extend({
  url: z.url().meta({
    title: 'URL',
    examples: ['https://example.com'],
  }),
});

export const managedChannelPatchSchema = patchSchema(
  managedChannelSchema,
  'name',
);

export const managedChannelsResource: ResourceDescriptor = {
  name: 'managed-channels',
  slice: 'managed-channels',
  key: 'name',
  description: 'Channels created by users. Doesn\'t include channels from other plugins.',
  keySchema: channelNameSchema,
  commands: {
    create: 'managed-channels:create',
    update: 'managed-channels:update',
    delete: 'managed-channels:delete',
  },
  forceDelete: true,
  page: {
    label: 'Channels',
    noun: 'channel',
    icon: 'live_tv',
    text: 'url',
  },
};

function provide(context: PluginContext): void {
  context.methods.channels.provide(
    context,
    Object.values(context.store.slice<ManagedChannelsState>('managed-channels').get()) as ManagedChannel[],
    { prefix: false },
  );
}

export const managedChannelsPlugin: Plugin = {
  name: 'managed-channels',
  dependencies: ['channels'],
  resources: [managedChannelsResource],

  onRegister(context) {
    const slice = context.store.register<ManagedChannelsState>({
      name: 'managed-channels',
      initialState: {},
      persistent: true,
      stateSchema: z.record(
        z.string(),
        managedChannelSchema,
      ),
      reducer: createReducer<ManagedChannelsState>({
        'managed-channels:created': (
          state,
          channel,
        ) => {
          state[channel.name] = channel;
        },
        'managed-channels:updated': (
          state,
          channel,
        ) => {
          state[channel.name] = channel;
        },
        'managed-channels:deleted': (
          state,
          { name },
        ) => {
          delete state[name];
        },
      }),
    });

    context.commands.register({
      name: 'managed-channels:create',
      description: 'Create a channel',
      schema: managedChannelSchema,
      handler: (channel) => {
        if (slice.get()[channel.name] !== undefined) {
          throw context.createError({
            kind: 'conflict',
            name: 'ChannelAlreadyExistsError',
            message: `Channel '${channel.name}' already exists`,
            metadata: { name: channel.name },
          });
        }
        context.bus.emit(
          'managed-channels:created',
          channel,
        );
        provide(context);
      },
    });

    context.commands.register({
      name: 'managed-channels:update',
      description: 'Update a channel. Only the specified fields change. The name can\'t be changed.',
      schema: z.object({
        name: channelNameSchema,
        patch: managedChannelPatchSchema,
      }),
      handler: ({
        name,
        patch,
      }) => {
        const existing = slice.get()[name];
        if (!existing) {
          throw context.createError({
            kind: 'not-found',
            name: 'ChannelNotFoundError',
            message: `Channel '${name}' not found`,
            metadata: { name },
          });
        }
        const merged = managedChannelSchema.parse(applyPatch(
          existing,
          patch,
        ));
        context.bus.emit(
          'managed-channels:updated',
          merged,
        );
        provide(context);
      },
    });

    context.commands.register({
      name: 'managed-channels:delete',
      description: 'Delete a channel. A channel that is in use is only deleted if `force` is set. It is then also removed from where it is used.',
      schema: z.object({
        name: channelNameSchema,
        force: z.boolean().optional(),
      }),
      overridesGuards: ({ force }) => force === true,
      handler: ({ name }) => {
        if (slice.get()[name] === undefined) {
          throw context.createError({
            kind: 'not-found',
            name: 'ChannelNotFoundError',
            message: `Channel '${name}' not found`,
            metadata: { name },
          });
        }
        context.bus.emit(
          'managed-channels:deleted',
          { name },
        );
        provide(context);
      },
    });
  },

  onStart: provide,
};
