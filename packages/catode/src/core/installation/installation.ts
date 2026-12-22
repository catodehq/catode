import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import {
  catodeHome,
  HOME_ENV,
} from '@/core/config';
import {
  findHostRoot,
  HOST_PACKAGE,
} from '@/core/installedPlugins';
import { createError } from '@/lib/errors';

export const appPrefix = (home: string): string => join(
  home,
  'app',
);

export const installedAppRoot = (home: string): string => join(
  appPrefix(home),
  'node_modules',
  HOST_PACKAGE,
);

export const wrapperPath = (home: string): string => join(
  home,
  'bin',
  'catode',
);

const samePath = async (
  a: string,
  b: string,
): Promise<boolean> => {
  try {
    return await realpath(a) === await realpath(b);
  } catch {
    return false;
  }
};

/** True when `hostRoot` is the service package of the installer-made installation in `home`. */
export async function isInstallation(
  home: string | undefined,
  hostRoot: string,
): Promise<boolean> {
  return home !== undefined && await samePath(
    installedAppRoot(home),
    hostRoot,
  );
}

/** `CATODE_HOME` when the running catode is that installation's own copy, otherwise undefined. */
export async function currentInstallation(env: NodeJS.ProcessEnv = process.env): Promise<string | undefined> {
  const home = catodeHome(env);
  return await isInstallation(
    home,
    await findHostRoot(),
  )
    ? home
    : undefined;
}

export async function requireInstallation(
  what: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string> {
  const home = await currentInstallation(env);
  if (home === undefined) {
    throw createError({
      name: 'InstallationRequiredError',
      message: `${what} needs a catode installation made by the installer `
        + `(${HOME_ENV} is ${catodeHome(env) ?? 'not set'}, or this catode does not run from it).`,
    });
  }
  return home;
}
