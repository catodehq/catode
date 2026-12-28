import { z } from 'zod';

export const devHttpConfigSchema = z.object({
  enabled: z.boolean().optional().meta({
    title: 'Enabled',
    description: 'Enable the server for developer tools',
  }),
  host: z.string().default('127.0.0.1').meta({
    title: 'Listen address',
    description: 'IP address that the server listens on',
  }),
  port: z.number().int().min(1).max(65535).default(5099)
    .meta({
      title: 'Port',
      description: 'Port of the server',
    }),
});
