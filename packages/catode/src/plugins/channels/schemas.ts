import { z } from '@/core/zod';
import {
  channelNameSchema,
  channelRefSchema,
  envSchema,
} from '@/schemas';

const MAX_INJECTION_BYTES = 4_000_000; // 4MB

export const channelDefinitionSchema = z.object({
  name: channelNameSchema,
  url: z.string().min(1),
  script: z.string().max(MAX_INJECTION_BYTES).optional(),
  css: z.string().max(MAX_INJECTION_BYTES).optional(),
  env: envSchema.optional(),
  privileged: z.boolean().default(false),
  interactive: z.boolean().default(false),
  description: z.string().max(256).optional(),
});

export const channelSchema = channelDefinitionSchema.extend({
  name: channelRefSchema,
  provider: z.string(),
});
