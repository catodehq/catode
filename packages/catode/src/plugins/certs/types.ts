import type { z } from '@/core/zod';
import type {
  certificateImportSchema,
  certificateSchema,
} from './certsPlugin';
import type { certsConfigSchema } from './configSchema';

export type CertsConfig = z.infer<typeof certsConfigSchema>;

export type Certificate = z.infer<typeof certificateSchema>;

export type CertsState = Record<string, Certificate>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'certs:created': Certificate;
    'certs:updated': Certificate;
    'certs:deleted': { name: string };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'certs:create': { args: z.input<typeof certificateSchema> };
    'certs:delete': { args: { name: string } };
    'certs:import': { args: z.input<typeof certificateImportSchema> };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface RendererStateMap {
    certs: CertsState;
  }
}
