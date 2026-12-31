import {
  NAME_MAX_LENGTH,
  NAME_PATTERN_SOURCE,
} from '@/core/name';
import { z } from '@/core/zod';
import {
  channelRefSchema,
  variablesSchema,
  nameSchema,
  percentPositionSchema,
  percentSizeSchema,
} from '@/schemas';

/** From the lowest to the one drawn on top. Each is above every layout. */
export const LAYER_LEVELS = [
  'normal',
  'cover',
  'alert',
] as const;

export const layerDefinitionSchema = z.object({
  name: nameSchema('layer name'),
  page: z.string().min(1)
    .optional(),
  channel: channelRefSchema.optional(),
  level: z.enum(LAYER_LEVELS).default('normal'),
  order: z.number().int()
    .default(0),
  x: percentPositionSchema.default(0),
  y: percentPositionSchema.default(0),
  width: percentSizeSchema.default(100),
  height: percentSizeSchema.default(100),
  interactive: z.boolean().default(false),
  background: z.string().min(1)
    .max(256)
    .optional(),
  variables: variablesSchema.optional(),
  slices: z.array(z.string().min(1)).optional(),
}).superRefine((
  {
    page,
    channel,
    slices,
  },
  ctx,
) => {
  if ((page === undefined) === (channel === undefined)) {
    ctx.addIssue({
      code: 'custom',
      message: 'a layer shows either a page or a channel: set exactly one of `page` and `channel`',
    });
  }
  if (channel !== undefined && slices !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['slices'],
      message: 'only a page receives slices; a channel receives `variables`',
    });
  }
});

export const layerRefSchema = z
  .string()
  .max(NAME_MAX_LENGTH * 2 + 1)
  .regex(
    new RegExp(`^${NAME_PATTERN_SOURCE}:${NAME_PATTERN_SOURCE}$`),
    'layer must be `<plugin>:<name>`',
  );
