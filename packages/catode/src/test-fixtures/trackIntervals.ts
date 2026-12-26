import { vi } from 'vitest';

export type TrackedIntervals = {
  started: unknown[];
  cleared: unknown[];
};

/**
 * Records the timers `setInterval` returns while `isTracked` says so, and every timer
 * passed to `clearInterval`. The timers stay real. `vi.restoreAllMocks()` ends it.
 */
export function trackIntervals(isTracked: () => boolean = () => true): TrackedIntervals {
  const started: unknown[] = [];
  const cleared: unknown[] = [];
  const realSetInterval = globalThis.setInterval;
  const realClearInterval = globalThis.clearInterval;
  vi.spyOn(
    globalThis,
    'setInterval',
  ).mockImplementation(((...args: Parameters<typeof setInterval>) => {
    const timer = realSetInterval(...args);
    if (isTracked()) {
      started.push(timer);
    }
    return timer;
  }) as typeof setInterval);
  vi.spyOn(
    globalThis,
    'clearInterval',
  ).mockImplementation((timer) => {
    cleared.push(timer);
    realClearInterval(timer);
  });
  return {
    started,
    cleared,
  };
}
