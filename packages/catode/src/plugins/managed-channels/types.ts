import type { z } from '@/core/zod';
import type {
  managedChannelPatchSchema,
  managedChannelSchema,
} from './managedChannelsPlugin';

export type ManagedChannel = z.infer<typeof managedChannelSchema>;

export type ManagedChannelsState = Record<string, ManagedChannel>;

export type ManagedChannelInput = z.input<typeof managedChannelSchema>;

export type ManagedChannelPatch = z.input<typeof managedChannelPatchSchema>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'managed-channels:created': ManagedChannel;
    'managed-channels:updated': ManagedChannel;
    'managed-channels:deleted': { name: string };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'managed-channels:create': { args: ManagedChannelInput };
    'managed-channels:update': {
      args: {
        name: string;
        patch: ManagedChannelPatch;
      };
    };
    'managed-channels:delete': {
      args: {
        name: string;
        force?: boolean;
      };
    };
  }
}
