import {
  NAME_MAX_LENGTH,
  NAME_PATTERN_SOURCE,
} from '@/core/name';
import { z } from '@/core/zod';
import { nameSchema } from '@/schemas';

export const addressDefinitionSchema = z.object({
  name: nameSchema('address name'),
  title: z.string().min(1).max(64),
  protocol: z.string().regex(
    /^[a-z][a-z0-9+.-]*$/,
    'protocol must be a URL scheme in lower case, like `http` or `ws`',
  ),
  host: z.string().min(1),
  port: z.number().int().min(1).max(65_535),
  path: z.string().startsWith('/').optional(),
  ui: z.boolean().default(false),
  order: z.number().int().default(0),
});

export const addressRefSchema = z
  .string()
  .max(NAME_MAX_LENGTH * 2 + 1)
  .regex(
    new RegExp(`^${NAME_PATTERN_SOURCE}:${NAME_PATTERN_SOURCE}$`),
    'address must be `<plugin>:<name>`',
  );
