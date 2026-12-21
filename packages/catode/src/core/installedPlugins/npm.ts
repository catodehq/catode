import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import {
  delimiter,
  dirname,
  resolve,
} from 'node:path';
import { createError } from '@/lib/errors';

export type NpmInvocation = {
  command: string;
  prefixArgs: string[];
  env: NodeJS.ProcessEnv;
};

// sharp compiles from source when the system has libvips, which needs a toolchain the box may not have.
const PREBUILT_ONLY = { SHARP_IGNORE_GLOBAL_LIBVIPS: '1' };

/**
 * How to run npm with the Node that is running this process. A Node install
 * ships npm beside the binary, so a private runtime needs nothing on PATH; the
 * `npm` on PATH is only the fallback for a Node packaged without one.
 */
export async function resolveNpm(execPath: string = process.execPath): Promise<NpmInvocation> {
  const nodeDir = dirname(await realpath(execPath));
  const cli = resolve(
    nodeDir,
    '..',
    'lib',
    'node_modules',
    'npm',
    'bin',
    'npm-cli.js',
  );
  // Install scripts of a plugin's dependencies run `node`; it has to be this one.
  const env = {
    ...PREBUILT_ONLY,
    ...process.env,
    PATH: [
      nodeDir,
      process.env['PATH'] ?? '',
    ].join(delimiter),
  };
  return existsSync(cli)
    ? {
        command: execPath,
        prefixArgs: [cli],
        env,
      }
    : {
        command: 'npm',
        prefixArgs: [],
        env,
      };
}

/** Runs npm against `prefix`, streaming its output. Rejects with a componentless error for the caller to tag. */
export async function runNpmIn(
  prefix: string,
  args: string[],
): Promise<void> {
  const npm = await resolveNpm();
  await new Promise<void>((
    done,
    fail,
  ) => {
    const child = spawn(
      npm.command,
      [
        ...npm.prefixArgs,
        ...args,
        '--prefix',
        prefix,
        '--no-audit',
        '--no-fund',
      ],
      {
        env: npm.env,
        stdio: [
          'ignore',
          'inherit',
          'inherit',
        ],
      },
    );
    child.on(
      'error',
      (cause: NodeJS.ErrnoException) => {
        fail(createError({
          name: 'NpmFailedError',
          message: cause.code === 'ENOENT'
            ? 'npm was found neither beside the running Node nor on PATH'
            : `npm ${args.join(' ')} could not be started`,
          cause,
        }));
      },
    );
    child.on(
      'exit',
      (code) => {
        if (code === 0) {
          done();
        } else {
          fail(createError({
            name: 'NpmFailedError',
            message: `npm ${args.join(' ')} failed (exit code ${String(code)})`,
          }));
        }
      },
    );
  });
}
