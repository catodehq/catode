import type { Channel } from '@/api/types';
import { createResourceContext } from '@/lib/resourceContext';

export const channelsContext = createResourceContext<Channel>('Channels');
export const useChannels = channelsContext.use;
