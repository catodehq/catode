import { execFile } from 'node:child_process';
import { createError } from '@/lib/errors';

export const PING_TIMEOUT_SECONDS = 5;

/**
 * Whether `host` answers one ping. Rejects only when the ping program could not be
 * started; a host that does not answer, or cannot be reached at all, is `false`.
 */
export function ping(
  host: string,
  signal: AbortSignal,
): Promise<boolean> {
  return new Promise((
    resolve,
    reject,
  ) => {
    execFile(
      'ping',
      [
        '-n',
        '-c',
        '1',
        '-W',
        String(PING_TIMEOUT_SECONDS),
        host,
      ],
      {
        signal,
        timeout: (PING_TIMEOUT_SECONDS + 1) * 1_000,
      },
      (error) => {
        if (error === null) {
          resolve(true);
        } else if (error.syscall === undefined) {
          resolve(false);
        } else {
          reject(createError({
            name: 'PingNotStartedError',
            message: `The ping program could not be started: ${error.message}`,
            cause: error,
          }));
        }
      },
    );
  });
}
