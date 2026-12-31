const LONGEST_TIMER_MS = 2 ** 31 - 1;

/**
 * Calls `callback` at the time `fireAt` (milliseconds since the epoch), however far away it is, and
 * returns the function that cancels it. `setTimeout` alone runs at once when the delay is longer
 * than about 24.8 days.
 */
export function setTimeoutAt(
  fireAt: number,
  callback: () => void,
): () => void {
  let handle: ReturnType<typeof setTimeout>;
  const arm = (): void => {
    const remaining = fireAt - Date.now();
    handle = remaining > LONGEST_TIMER_MS
      ? setTimeout(
          arm,
          LONGEST_TIMER_MS,
        )
      : setTimeout(
          callback,
          Math.max(
            0,
            remaining,
          ),
        );
  };
  arm();
  return () => {
    clearTimeout(handle);
  };
}
