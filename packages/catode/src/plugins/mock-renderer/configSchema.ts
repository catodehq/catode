import { z } from 'zod';

export const mockRendererConfigSchema = z.object({
  enabled: z.boolean().default(false).meta({
    title: 'Enabled',
    description: 'Set to true to enable the mock renderer',
  }),
  url: z.string().url().default('ws://127.0.0.1:5100/')
    .meta({
      title: 'Bridge URL',
      description: 'WebSocket URL of the renderer bridge to connect to',
    }),
});
