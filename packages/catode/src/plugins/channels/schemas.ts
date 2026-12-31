import { z } from '@/core/zod';
import {
  channelNameSchema,
  channelRefSchema,
  variablesSchema,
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
    description: 'Give the page access to Node.js. Only enable this for pages you trust, because they can then control the renderer computer.',
  })
    .default(false),
  interactive: z.boolean().meta({
    title: 'Interactive',
    description: 'Allow mouse and touch input on the page',
  })
    .default(false),
  script: z.string().max(MAX_INJECTION_BYTES)
    .meta({
      title: 'Script',
      description: 'JavaScript that runs after the page has loaded',
      contentMediaType: 'text/javascript',
    })
    .optional(),
  css: z.string().max(MAX_INJECTION_BYTES)
    .meta({
      title: 'CSS',
      description: 'CSS that is added to the page',
      contentMediaType: 'text/css',
    })
    .optional(),
  variables: variablesSchema.meta({
    title: 'Variables',
    description: 'Values that are passed to the page. Outputs can override them.',
    examples: [{ city: 'Zurich' }],
  }).optional(),
});

export const channelSchema = channelDefinitionSchema.extend({
  name: channelRefSchema,
  provider: z.string(),
});
