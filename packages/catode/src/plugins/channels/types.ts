import type { z } from '@/core/zod';
import type {
  channelPatchSchema,
  channelSchema,
} from './channelsPlugin';

export type Channel = z.infer<typeof channelSchema>;

export type ChannelsState = Record<string, Channel>;

export type ChannelInput = z.input<typeof channelSchema>;

export type ChannelPatch = z.input<typeof channelPatchSchema>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'channels:created': Channel;
    'channels:updated': Channel;
    'channels:deleted': { name: string };
  }
}

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'channels:create': ChannelInput;
    'channels:update': {
      name: string;
      patch: ChannelPatch;
    };
    'channels:delete': {
      name: string;
      force?: boolean;
    };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface RendererStateMap {
    channels: ChannelsState;
  }
}
