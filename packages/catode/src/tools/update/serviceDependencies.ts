import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import satisfies from 'semver/functions/satisfies.js';
import {
  appPrefix,
  installedAppRoot,
} from '@/core/installation';
import { HOST_PACKAGE } from '@/core/installedPlugins';

type Manifest = {
  version: string;
  dependencies?: Record<string, string>;
};

export async function readManifest(packageRoot: string): Promise<Manifest> {
  return JSON.parse(await readFile(
    join(
      packageRoot,
      'package.json',
    ),
    'utf8',
  )) as Manifest;
}

/** Whether what is recorded for a package is a range (`^1.2.3`) and not the installed version itself or a file. */
export const isRangeAround = (
  recorded: string | undefined,
  installed: string,
): boolean => recorded !== undefined && recorded !== installed && satisfies(
  installed,
  recorded,
);

const readLockfile = (prefix: string): Promise<string> => readFile(
  join(
    prefix,
    'package-lock.json',
  ),
  'utf8',
);

/** Runs npm with these arguments in an npm prefix. */
export type RunNpm = (prefix: string, args: string[]) => Promise<void>;

/**
 * Brings every package below the service to the newest version its range
 * allows. Installing a newer service does not do that: npm keeps a package
 * that is already there and still fits. Resolves with whether any changed.
 */
export async function refreshServiceDependencies(
  home: string,
  npm: RunNpm,
): Promise<boolean> {
  const prefix = appPrefix(home);
  const recorded = (await readManifest(prefix)).dependencies?.[HOST_PACKAGE];
  const { version } = await readManifest(installedAppRoot(home));
  // `npm update` moves a package inside the range recorded for it, which would undo `catode update --to`.
  if (isRangeAround(
    recorded,
    version,
  )) {
    await npm(
      prefix,
      [
        'install',
        `${HOST_PACKAGE}@${version}`,
        '--save-exact',
        '--omit=dev',
      ],
    );
  }
  const before = await readLockfile(prefix);
  await npm(
    prefix,
    [
      'update',
      '--omit=dev',
    ],
  );
  return await readLockfile(prefix) !== before;
}
