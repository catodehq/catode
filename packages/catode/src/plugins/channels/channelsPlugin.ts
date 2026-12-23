import type { Plugin } from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import {
  channelNameSchema,
  envSchema,
} from '@/schemas';
import type { ChannelsState } from './types';

const MAX_INJECTION_BYTES = 4_000_000; // 4MB

export const channelSchema = z.object({
  name: channelNameSchema,
  url: z.url(),
  script: z.string().max(MAX_INJECTION_BYTES).optional(),
  css: z.string().max(MAX_INJECTION_BYTES).optional(),
  env: envSchema.optional(),
  privileged: z.boolean().default(false),
  interactive: z.boolean().default(false),
  description: z.string().max(256).optional(),
});

// `.partial()` would let `.default(false)` fire for absent patch keys, silently resetting them.
// Override back to plain optional so a patch only changes what it names.
export const channelPatchSchema = channelSchema
  .omit({ name: true })
  .partial()
  .extend({
    privileged: z.boolean().optional(),
    interactive: z.boolean().optional(),
  });

export const channelsResource: ResourceDescriptor = {
  name: 'channels',
  slice: 'channels',
  key: 'name',
  description: 'Channels (web pages) shown on displays',
  keySchema: channelNameSchema,
  commands: {
    create: 'channels:create',
    update: 'channels:update',
    delete: 'channels:delete',
  },
  forceDelete: true,
  bodySchema: {
    create: channelSchema,
    update: channelPatchSchema,
  },
};

export const channelsPlugin: Plugin = {
  name: 'channels',
  resources: [channelsResource],
  rendererSlices: ['channels'],

  onRegister(context) {
    const slice = context.store.register<ChannelsState>({
      name: 'channels',
      initialState: {},
      persistent: true,
      stateSchema: z.record(
        z.string(),
        channelSchema,
      ),
      reducer: createReducer<ChannelsState>({
        'channels:created': (
          state,
          channel,
        ) => {
          state[channel.name] = channel;
        },
        'channels:updated': (
          state,
          channel,
        ) => {
          state[channel.name] = channel;
        },
        'channels:deleted': (
          state,
          { name },
        ) => {
          delete state[name];
        },
      }),
    });

    context.commands.register({
      name: 'channels:create',
      description: 'Create a new channel',
      schema: channelSchema,
      handler: (channel) => {
        if (slice.get()[channel.name] !== undefined) {
          throw context.createError({
            name: 'ChannelAlreadyExistsError',
            message: `Channel '${channel.name}' already exists`,
            metadata: { name: channel.name },
          });
        }
        context.bus.emit(
          'channels:created',
          channel,
        );
      },
    });

    context.commands.register({
      name: 'channels:update',
      description: 'Update a channel by name (patch; name itself is immutable)',
      schema: z.object({
        name: channelNameSchema,
        patch: channelPatchSchema,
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
        const merged = channelSchema.parse({
          ...existing,
          ...patch,
          name,
        });
        context.bus.emit(
          'channels:updated',
          merged,
        );
      },
    });

    context.commands.register({
      name: 'channels:delete',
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
          'channels:deleted',
          { name },
        );
      },
    });
  },
};
