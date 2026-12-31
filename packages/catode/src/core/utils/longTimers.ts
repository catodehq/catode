const LONGEST_TIMER_MS = 2 ** 31 - 1;

/**
 * Calls `callback` at the time `fireAt` (milliseconds since the epoch), however far away it is, and
 * returns the function that cancels it. `setTimeout` alone runs after 1 ms when the delay is longer
 * than about 24.8 days.
 */
export function setTimeoutAt(
  fireAt: number,
  callback: () => void,
): () => void {
  let handle: NodeJS.Timeout;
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

/**
 * Calls `callback` every `everyMs` milliseconds, the first time after one interval, however long
 * the interval is, and returns the function that stops it. `setInterval` alone runs every 1 ms
 * when the interval is longer than about 24.8 days.
 */
export function setIntervalEvery(
  everyMs: number,
  callback: () => void,
): () => void {
  let cancel: () => void;
  const arm = (): void => {
    cancel = setTimeoutAt(
      Date.now() + everyMs,
      () => {
        arm();
        callback();
      },
    );
  };
  arm();
  return () => {
    cancel();
  };
}
