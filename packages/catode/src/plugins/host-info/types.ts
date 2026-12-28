import type { z } from '@/core/zod';
import type { hostInfoConfigSchema } from './configSchema';
import type { CpuInfo } from './cpu';
import type { NetworkInfo } from './network';
import type { OsInfo } from './os';
import type { SdCardInfo } from './sd';

export type HostInfoConfig = z.infer<typeof hostInfoConfigSchema>;

export type HostInfoState = {
  name: string; // context.deviceName (--name / config.name, defaults to hostname)
  hostname: string; // os.hostname() — distinct from name even when they coincide
  os: OsInfo | null;
  cpu: CpuInfo | null;
  sd: SdCardInfo | null;
  network: NetworkInfo;
};

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'host-info:network-changed': { network: NetworkInfo };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface QueryMap {
    'host-info:get': {
      args: Record<string, never>;
      result: HostInfoState;
    };
  }

  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface RendererStateMap {
    'host-info': HostInfoState;
  }
}
