import { defineCollection } from '@/core/collection';
import type {
  Plugin,
  PluginContext,
} from '@/core/plugin';
import type { DeepReadonly } from '@/core/storage';
import { z } from '@/core/zod';
import { channelDefinitionSchema } from '@/plugins/channels';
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

export const managedChannels = defineCollection({
  name: 'managed-channels',
  noun: 'channel',
  key: 'name',
  schema: managedChannelSchema,
  description: 'Channels created by users. Doesn\'t include channels from other plugins.',
  forceDelete: true,
  page: {
    label: 'Channels',
    icon: 'live_tv',
    text: 'url',
  },
});

function provide(
  context: PluginContext,
  channels: DeepReadonly<ManagedChannelsState>,
): void {
  context.methods.channels.provide(
    context,
    Object.values(channels) as ManagedChannel[],
    { prefix: false },
  );
}

export const managedChannelsPlugin: Plugin = {
  name: 'managed-channels',
  dependencies: ['channels'],
  resources: [managedChannels.resource],

  onRegister(context) {
    const { slice } = managedChannels.register(context);
    context.onCleanup(slice.subscribe(
      (state) => state,
      (channels) => provide(
        context,
        channels,
      ),
    ));
  },

  onStart(context) {
    provide(
      context,
      context.store.slice<ManagedChannelsState>(managedChannels.name).get(),
    );
  },
};
