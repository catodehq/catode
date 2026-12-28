import type { z } from '@/core/zod';
import type { restApiConfigSchema } from './configSchema';

export type RestApiConfig = z.infer<typeof restApiConfigSchema>;
