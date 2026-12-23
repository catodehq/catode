import type { Store } from '@/core/storage';
import type {
  Channel,
  ChannelsState,
} from './types';

export function findChannel(
  store: Store,
  name: string,
): Channel | undefined {
  return store.slice<ChannelsState>('channels').get()[name];
}
