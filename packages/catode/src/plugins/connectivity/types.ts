import type { z } from '@/core/zod';
import type { connectivityConfigSchema } from './configSchema';

export type ConnectivityConfig = z.infer<typeof connectivityConfigSchema>;

export type ConnectivityStatus = 'unknown' | 'online' | 'no-internet' | 'no-network';

export type ConnectivityState = {
  status: ConnectivityStatus;
};

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'connectivity:changed': { status: ConnectivityStatus };
  }
}
