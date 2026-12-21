import type { z } from '@/core/zod';
import type { devHttpConfigSchema } from './configSchema';

export type DevHttpConfig = z.infer<typeof devHttpConfigSchema>;
