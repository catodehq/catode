import type { z } from '@/core/zod';
import type { connectivityCheckConfigSchema } from './configSchema';

export type ConnectivityCheckConfig = z.infer<typeof connectivityCheckConfigSchema>;

export type ConnectivityStatus = 'unknown' | 'online' | 'no-internet' | 'no-network';

export type ConnectivityCheckState = {
  status: ConnectivityStatus;
};

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'connectivity-check:changed': { status: ConnectivityStatus };
  }
}
