import type { z } from '@/core/zod';
import type { restApiConfigSchema } from './configSchema';

export type RestApiConfig = z.infer<typeof restApiConfigSchema>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'rest-api:started': {
      host: string;
      port: number;
    };
  }
}
