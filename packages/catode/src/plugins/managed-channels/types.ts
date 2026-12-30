import type {
  CollectionCommands,
  CollectionEvents,
} from '@/core/collection';
import type { z } from '@/core/zod';
import type {
  managedChannels,
  managedChannelSchema,
} from './managedChannelsPlugin';

export type ManagedChannel = z.infer<typeof managedChannelSchema>;

export type ManagedChannelsState = Record<string, ManagedChannel>;

export type ManagedChannelInput = z.input<typeof managedChannelSchema>;

export type ManagedChannelPatch = z.input<typeof managedChannels.patchSchema>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap extends CollectionEvents<typeof managedChannels> {}
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap extends CollectionCommands<typeof managedChannels> {}
}
