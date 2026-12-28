import parseDuration from 'parse-duration';
import { z } from 'zod';

const SHORTEST_INTERVAL_MS = 1_000;
const LONGEST_TIMER_MS = 2 ** 31 - 1;

export function durationMs(text: string): number | undefined {
  const parsed = parseDuration(text);
  return parsed != null && Number.isFinite(parsed) && parsed > 0
    ? Math.round(parsed)
    : undefined;
}

export const keepForSchema = z
  .string()
  .min(1)
  .refine(
    (value) => durationMs(value) !== undefined,
    { message: 'must be a positive duration (e.g. "1h", "7d")' },
  );

const intervalSchema = z
  .string()
  .min(1)
  .refine(
    (value) => {
      const interval = durationMs(value);
      return interval !== undefined
        && interval >= SHORTEST_INTERVAL_MS
        && interval <= LONGEST_TIMER_MS;
    },
    { message: 'must be a duration between 1 second and 24 days (e.g. "10m", "6h")' },
  );

export const screenshotsConfigSchema = z.object({
  capture: z.object({
    every: intervalSchema.meta({
      title: 'Capture interval',
      description: 'How often every connected renderer is asked for a screenshot, as a duration (`10m`, `1h`). Counted from the start of the gateway.',
    }),
  }).optional().meta({
    title: 'Automatic capture',
    description: 'Unset: a screenshot is taken only when the `screenshots:capture` command runs.',
  }),
  cleanup: z.object({
    every: intervalSchema.meta({
      title: 'Cleanup interval',
      description: 'How often old screenshots are removed, as a duration (`6h`, `1d`). The cleanup also runs once when the gateway starts.',
    }),
    'keep-last': z.number().int().positive().optional().meta({
      title: 'Keep the newest',
      description: 'A screenshot is kept while it is among this many newest of its renderer.',
    }),
    'keep-for': keepForSchema.optional().meta({
      title: 'Keep for',
      description: 'A screenshot is kept while it is younger than this duration (`7d`).',
    }),
  }).refine(
    (value) => value['keep-last'] !== undefined || value['keep-for'] !== undefined,
    { message: 'Set at least one of `keep-last` or `keep-for`' },
  ).optional().meta({
    title: 'Automatic cleanup',
    description: 'Unset: screenshots are removed only when the `screenshots:cleanup` command runs. A screenshot that either rule keeps is kept.',
  }),
});
