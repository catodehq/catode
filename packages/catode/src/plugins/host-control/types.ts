import type { z } from '@/core/zod';
import type { hostControlConfigSchema } from './configSchema';

export type HostControlConfig = z.infer<typeof hostControlConfigSchema>;

export type HostControlAction = keyof HostControlConfig;

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'host-control:reboot': { args: Record<string, never> };
    'host-control:shutdown': { args: Record<string, never> };
    'host-control:restart-application': { args: Record<string, never> };
  }
}
