const FIRST_RETRY_MS = 1_000;
const LONGEST_RETRY_MS = 30_000;

export function retryDelayMs(failuresInARow: number): number {
  return Math.min(
    FIRST_RETRY_MS * 2 ** (failuresInARow - 1),
    LONGEST_RETRY_MS,
  );
}
