import type {
  Plugin,
  PluginContext,
} from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import {
  channelDefinitionSchema,
  provideChannels,
} from '@/plugins/channels';
import { channelNameSchema } from '@/schemas';
import type {
  ManagedChannel,
  ManagedChannelsState,
} from './types';

export const managedChannelSchema = channelDefinitionSchema.extend({ url: z.url() });

// `.partial()` would let `.default(false)` fire for absent patch keys, silently resetting them.
// Override back to plain optional so a patch only changes what it names.
export const managedChannelPatchSchema = managedChannelSchema
  .omit({ name: true })
  .partial()
  .extend({
    privileged: z.boolean().optional(),
    interactive: z.boolean().optional(),
  });

export const managedChannelsResource: ResourceDescriptor = {
  name: 'managed-channels',
  slice: 'managed-channels',
  key: 'name',
  description: 'Channels (web pages) managed in catode, as opposed to those a plugin provides',
  keySchema: channelNameSchema,
  commands: {
    create: 'managed-channels:create',
    update: 'managed-channels:update',
    delete: 'managed-channels:delete',
  },
  forceDelete: true,
  bodySchema: {
    create: managedChannelSchema,
    update: managedChannelPatchSchema,
  },
};

function provide(context: PluginContext): void {
  provideChannels(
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
      description: 'Create a new channel',
      schema: managedChannelSchema,
      handler: (channel) => {
        if (slice.get()[channel.name] !== undefined) {
          throw context.createError({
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
      description: 'Update a channel by name (patch; name itself is immutable)',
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
            name: 'ChannelNotFoundError',
            message: `Channel '${name}' not found`,
            metadata: { name },
          });
        }
        const merged = managedChannelSchema.parse({
          ...existing,
          ...patch,
          name,
        });
        context.bus.emit(
          'managed-channels:updated',
          merged,
        );
        provide(context);
      },
    });

    context.commands.register({
      name: 'managed-channels:delete',
      description: 'Delete a channel. Refused while something shows it, unless `force` is set: then it is removed there too',
      schema: z.object({
        name: channelNameSchema,
        force: z.boolean().optional(),
      }),
      overridesGuards: ({ force }) => force === true,
      handler: ({ name }) => {
        if (slice.get()[name] === undefined) {
          throw context.createError({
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
