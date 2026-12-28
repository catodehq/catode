import { z } from 'zod';
import {
  durationMs,
  intervalSchema,
} from '../../schemas/interval.ts';

export const keepForSchema = z
  .string()
  .min(1)
  .refine(
    (value) => durationMs(value) !== undefined,
    { message: 'must be a positive duration (e.g. "1h", "7d")' },
  );

export const screenshotsConfigSchema = z.object({
  capture: z.object({
    every: intervalSchema.meta({
      title: 'Capture interval',
      description: 'Interval between screenshots, for example `10m` or `1h`. The first interval starts when the gateway starts.',
    }),
  }).optional().meta({
    title: 'Automatic capture',
    description: 'Automatic screenshots. If not set, screenshots are only taken by the command `screenshots:capture`.',
  }),
  cleanup: z.object({
    every: intervalSchema.meta({
      title: 'Cleanup interval',
      description: 'Interval between cleanups, for example `6h` or `1d`. A cleanup also runs when the gateway starts.',
    }),
    'keep-last': z.number().int().positive().optional().meta({
      title: 'Keep the newest',
      description: 'Number of screenshots to keep for each renderer',
    }),
    'keep-for': keepForSchema.optional().meta({
      title: 'Keep for',
      description: 'Keep screenshots that are newer than this duration, for example `7d`',
    }),
  }).refine(
    (value) => value['keep-last'] !== undefined || value['keep-for'] !== undefined,
    { message: 'Set at least one of `keep-last` or `keep-for`' },
  ).optional().meta({
    title: 'Automatic cleanup',
    description: 'Automatic deletion of old screenshots. If not set, screenshots are only deleted by the command `screenshots:cleanup`. A screenshot is kept if it matches `keep-last` or `keep-for`.',
  }),
});
