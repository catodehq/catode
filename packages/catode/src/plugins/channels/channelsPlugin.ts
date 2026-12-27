import type { Plugin } from '@/core/plugin';
import { replaceProvided } from '@/core/provided';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import { channelRefSchema } from '@/schemas';
import { provideChannels } from './provideChannels';
import type {
  ChannelProvidersState,
  ChannelsMethods,
  ChannelsState,
} from './types';

const methods: ChannelsMethods = { provide: provideChannels };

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
    context.provideMethods(methods);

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
        ) => replaceProvided(
          state,
          provider,
          channels,
        ),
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
