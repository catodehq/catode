import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Tool } from '@/cli';
import {
  catodeHome,
  HOME_ENV,
} from '@/core/config';
import {
  appPrefix,
  installedAppRoot,
  isInstallation,
} from '@/core/installation';
import {
  findHostRoot,
  HOST_PACKAGE,
  runNpmIn,
} from '@/core/installedPlugins';
import {
  runningServices,
  serviceHostFor,
  unitName,
} from '@/core/service';
import { createError } from '@/lib/errors';

async function readVersion(packageRoot: string): Promise<string> {
  const manifest = JSON.parse(await readFile(
    join(
      packageRoot,
      'package.json',
    ),
    'utf8',
  )) as { version: string };
  return manifest.version;
}

export type UpdateOptions = {
  /** `CATODE_HOME`, if set. */
  home: string | undefined;
  /** Package root of the catode that is running. */
  hostRoot: string;
  /** What to install; anything npm accepts. */
  spec: string;
};

/**
 * Replaces the service package of an installer-made installation
 * (`<home>/app`). Refuses anything else: a source checkout or a global npm
 * install is updated the way it was installed, not from here.
 */
export async function updateInstallation(options: UpdateOptions): Promise<{
  from: string;
  to: string;
}> {
  const {
    home,
    hostRoot,
    spec,
  } = options;
  if (home === undefined || !await isInstallation(
    home,
    hostRoot,
  )) {
    throw createError({
      name: 'UpdateUnsupportedError',
      message: `This catode runs from ${hostRoot}, which is not an installation made by the installer `
        + `(${HOME_ENV} is ${home ?? 'not set'}). Update it the way it was installed.`,
      metadata: { hostRoot },
    });
  }
  const from = await readVersion(hostRoot);
  await runNpmIn(
    appPrefix(home),
    [
      'install',
      spec,
      '--omit=dev',
    ],
  );
  return {
    from,
    to: await readVersion(installedAppRoot(home)),
  };
}

// The running process is still the old version; only the new one can say what it accepts.
function listPluginsWithNewVersion(home: string): Promise<void> {
  return new Promise((done) => {
    spawn(
      process.execPath,
      [
        join(
          installedAppRoot(home),
          'dist',
          'main.js',
        ),
        'plugins',
        'list',
      ],
      { stdio: 'inherit' },
    ).on(
      'exit',
      () => {
        done();
      },
    ).on(
      'error',
      () => {
        done();
      },
    );
  });
}

async function restartNote(home: string): Promise<string> {
  const running = await runningServices(serviceHostFor(home)).catch(() => []);
  if (running.length === 0) {
    return 'A gateway that is already running keeps the old version until it is restarted.';
  }
  return [
    'Still running the old version:',
    ...running.map((tool) => `  ${unitName(tool)}  restart with: catode ${tool} restart`),
  ].join('\n');
}

export const updateTool: Tool = {
  name: 'update',
  description: 'Update an installer-made catode installation to the latest (or a given) version',
  builder: (yargs) => yargs
    .option(
      'to',
      {
        type: 'string',
        default: `${HOST_PACKAGE}@latest`,
        describe: 'What to install: a version (`@catode/catode@3.1.0`), a tarball, or any other npm spec',
      },
    ),
  async run(argv) {
    const home = catodeHome();
    try {
      const {
        from,
        to,
      } = await updateInstallation({
        home,
        hostRoot: await findHostRoot(),
        spec: String(argv['to']),
      });
      if (from === to) {
        process.stdout.write(`catode ${to} is already installed.\n`);
        return 0;
      }
      process.stdout.write(`catode ${from} -> ${to}.\n`);
      if (home !== undefined) {
        process.stdout.write(`${await restartNote(home)}\n`);
        process.stdout.write('\nInstalled plugins under the new version:\n');
        await listPluginsWithNewVersion(home);
      }
      return 0;
    } catch (error) {
      process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`);
      return 1;
    }
  },
};
