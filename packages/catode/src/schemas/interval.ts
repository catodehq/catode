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

/** How often something runs, as a duration a Node timer can take: 1 second to 24 days. */
export const intervalSchema = z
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
