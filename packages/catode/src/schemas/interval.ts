import parseDuration from 'parse-duration';
import { z } from 'zod';

const SHORTEST_INTERVAL_MS = 1_000;

export function durationMs(text: string): number | undefined {
  const parsed = parseDuration(text);
  return parsed != null && Number.isFinite(parsed) && parsed > 0
    ? Math.round(parsed)
    : undefined;
}

/** How often something runs, or how long something lasts: a duration of at least 1 second. */
export const intervalSchema = z
  .string()
  .min(1)
  .refine(
    (value) => {
      const interval = durationMs(value);
      return interval !== undefined && interval >= SHORTEST_INTERVAL_MS;
    },
    { message: 'must be a duration of at least 1 second (e.g. "10m", "6h")' },
  );
