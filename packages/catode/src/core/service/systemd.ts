import { spawn } from 'node:child_process';

export type CommandResult = {
  code: number;
  stdout: string;
  stderr: string;
};

/** The three programs service management talks to. `systemctl` always runs with `--user`. */
export type Systemd = {
  systemctl: (args: string[]) => Promise<CommandResult>;
  loginctl: (args: string[]) => Promise<CommandResult>;
  /** Runs journalctl on this terminal and resolves with its exit code. */
  journalctl: (args: string[]) => Promise<number>;
};

const COMMAND_NOT_FOUND = 127;

function capture(
  command: string,
  args: string[],
): Promise<CommandResult> {
  return new Promise((done) => {
    const child = spawn(
      command,
      args,
      {
        stdio: [
          'ignore',
          'pipe',
          'pipe',
        ],
      },
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on(
      'data',
      (chunk: Buffer) => {
        stdout += chunk.toString();
      },
    );
    child.stderr.on(
      'data',
      (chunk: Buffer) => {
        stderr += chunk.toString();
      },
    );
    child.on(
      'error',
      (error) => {
        done({
          code: COMMAND_NOT_FOUND,
          stdout,
          stderr: `${command}: ${error.message}`,
        });
      },
    );
    child.on(
      'close',
      (code) => {
        done({
          code: code ?? 1,
          stdout,
          stderr,
        });
      },
    );
  });
}

function attached(
  command: string,
  args: string[],
): Promise<number> {
  return new Promise((done) => {
    const child = spawn(
      command,
      args,
      { stdio: 'inherit' },
    );
    child.on(
      'error',
      (error) => {
        process.stderr.write(`${command}: ${error.message}\n`);
        done(COMMAND_NOT_FOUND);
      },
    );
    child.on(
      'close',
      (code) => {
        done(code ?? 0);
      },
    );
  });
}

export const hostSystemd: Systemd = {
  systemctl: (args) => capture(
    'systemctl',
    [
      '--user',
      ...args,
    ],
  ),
  loginctl: (args) => capture(
    'loginctl',
    args,
  ),
  journalctl: (args) => attached(
    'journalctl',
    args,
  ),
};
