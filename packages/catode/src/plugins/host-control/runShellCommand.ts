import { exec } from 'node:child_process';

export type ShellCommandResult
  = | { ok: true }
    | {
      ok: false;
      reason: string;
    };

export function runShellCommand(
  shellCommand: string,
  timeoutMs: number,
): Promise<ShellCommandResult> {
  return new Promise((resolve) => {
    exec(
      shellCommand,
      { timeout: timeoutMs },
      (
        error,
        _stdout,
        stderr,
      ) => {
        if (error === null) {
          resolve({ ok: true });
          return;
        }
        if (error.killed === true) {
          resolve({
            ok: false,
            reason: `it did not finish within ${timeoutMs / 1000} s`,
          });
          return;
        }
        const output = stderr.trim();
        resolve({
          ok: false,
          reason: output === ''
            ? `exit code ${error.code}`
            : `exit code ${error.code}: ${output}`,
        });
      },
    );
  });
}
