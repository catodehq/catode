import { z } from 'zod';

export const devHttpConfigSchema = z.object({
  enabled: z.boolean().optional().meta({
    title: 'Enabled',
    description: 'Set to false to disable the dev-http server',
  }),
  host: z.string().default('127.0.0.1').meta({
    title: 'Listen address',
    description: 'TCP host the dev-http server binds to',
  }),
  port: z.number().int().min(1).max(65535).default(5099)
    .meta({
      title: 'Port',
      description: 'TCP port the dev-http server listens on',
    }),
});
