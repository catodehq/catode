import type { z } from '@/core/zod';
import type {
  channelDefinitionSchema,
  channelSchema,
} from './schemas';

/**
 * What a provider passes in: the name without a prefix, and a full URL or one
 * relative to the content the plugin mounts.
 */
export type ChannelDefinition = z.input<typeof channelDefinitionSchema>;

/** A displayable channel, whoever provides it. */
export type Channel = z.infer<typeof channelSchema>;

export type ChannelsState = Record<string, Channel>;

export type ChannelProvidersState = Record<string, { prefix: boolean }>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'channels:provided': {
      provider: string;
      prefix: boolean;
      channels: ChannelsState;
    };
  }

  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface QueryMap {
    'channels:get': {
      args: { name: string };
      result: Channel | undefined;
    };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface RendererStateMap {
    channels: ChannelsState;
  }
}
