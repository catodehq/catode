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

export function mergeEnv(
  defaults: Channel['env'],
  override: Channel['env'],
): Channel['env'] {
  if (!defaults && !override) {
    return undefined;
  }
  return {
    ...defaults,
    ...override,
  };
}
