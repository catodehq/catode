import { z } from 'zod';

export const certsConfigSchema = z.object({
  connectTimeoutMs: z.number().int().min(100).max(60_000).default(5000)
    .meta({
      title: 'Connect timeout',
      description: 'Connection timeout of `certs:import` in milliseconds',
    }),
});
