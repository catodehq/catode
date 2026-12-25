import type { Plugin } from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import { channelRefSchema } from '@/schemas';
import type {
  ChannelProvidersState,
  ChannelsState,
} from './types';

export const channelsResource: ResourceDescriptor = {
  name: 'channels',
  slice: 'channels',
  key: 'name',
  description: 'Every channel that can be displayed, whichever plugin provides it',
  keySchema: channelRefSchema,
};

export const channelsPlugin: Plugin = {
  name: 'channels',
  resources: [channelsResource],
  rendererSlices: ['channels'],

  onRegister(context) {
    context.store.register<ChannelsState>({
      name: 'channels',
      initialState: {},
      persistent: false,
      reducer: createReducer<ChannelsState>({
        'channels:provided': (
          state,
          {
            provider,
            channels,
          },
        ) => {
          for (const [
            name,
            channel,
          ] of Object.entries(state)) {
            if (channel.provider === provider) {
              delete state[name];
            }
          }
          Object.assign(
            state,
            channels,
          );
        },
      }),
    });

    context.store.register<ChannelProvidersState>({
      name: 'channel-providers',
      initialState: {},
      persistent: false,
      reducer: createReducer<ChannelProvidersState>({
        'channels:provided': (
          state,
          {
            provider,
            prefix,
          },
        ) => {
          state[provider] = { prefix };
        },
      }),
    });

    context.queries.register({
      name: 'channels:get',
      description: 'One displayable channel by the name an output or a setting refers to it with.',
      slices: ['channels'],
      schema: z.object({ name: channelRefSchema }),
      select: (
        { channels }: { channels: ChannelsState },
        { name },
      ) => channels[name],
    });
  },
};
