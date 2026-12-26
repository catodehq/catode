class TimeoutError extends Error {
  readonly isTimeout = true;
  constructor(ms: number) {
    super(`Timed out after ${ms}ms`);
    this.name = 'TimeoutError';
  }
}

export function isTimeoutError(error: unknown): error is TimeoutError {
  return error instanceof TimeoutError;
}

export async function runWithTimeout<T>(
  fn: () => Promise<T> | T,
  ms: number,
): Promise<T> {
  // Promise.resolve().then(fn) ensures synchronous throws are captured as rejections.
  const work = Promise.resolve().then(fn);
  // Prevent unhandled rejection if the timeout wins the race.
  work.catch(() => undefined);

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((
    _,
    reject,
  ) => {
    timer = setTimeout(
      () => reject(new TimeoutError(ms)),
      ms,
    );
  });

  try {
    return await Promise.race([
      work,
      timeout,
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
