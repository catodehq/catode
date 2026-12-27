import { z } from '@/core/zod';
import {
  channelNameSchema,
  channelRefSchema,
  envSchema,
} from '@/schemas';

const MAX_INJECTION_BYTES = 4_000_000; // 4MB

export const channelDefinitionSchema = z.object({
  name: channelNameSchema.meta({
    title: 'Name',
    examples: ['weather'],
  }),
  url: z.string().min(1)
    .meta({ title: 'URL' }),
  description: z.string().max(256)
    .meta({ title: 'Description' })
    .optional(),
  privileged: z.boolean().meta({
    title: 'Privileged',
    description: 'The page can use Node.js. Only for a page you trust with this host',
  })
    .default(false),
  interactive: z.boolean().meta({
    title: 'Interactive',
    description: 'Clicks and touches on the display reach the page',
  })
    .default(false),
  script: z.string().max(MAX_INJECTION_BYTES)
    .meta({
      title: 'Script',
      description: 'JavaScript that runs in the page once it has loaded',
      contentMediaType: 'text/javascript',
    })
    .optional(),
  css: z.string().max(MAX_INJECTION_BYTES)
    .meta({
      title: 'CSS',
      description: 'Styles added to the page',
      contentMediaType: 'text/css',
    })
    .optional(),
  env: envSchema.meta({
    title: 'Env',
    description: 'Values the page receives. An output that shows the channel can override them',
    examples: [{ city: 'Zurich' }],
  }).optional(),
});

export const channelSchema = channelDefinitionSchema.extend({
  name: channelRefSchema,
  provider: z.string(),
});
