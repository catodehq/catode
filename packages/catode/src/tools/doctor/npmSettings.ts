import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { installationNpmrc } from '@/core/installedPlugins';
import type { DoctorCheck } from './DoctorTool';

const READABLE_BY_OTHERS = 0o044;

export const accountNpmrcPath = (): string => join(
  homedir(),
  '.npmrc',
);

async function modeOf(path: string): Promise<number | undefined> {
  try {
    return (await stat(path)).mode;
  } catch {
    return undefined;
  }
}

/** Which file the npm of the installation in `home` reads its settings from, and who else can read it. */
export async function npmSettingsChecks(
  home: string,
  accountNpmrc: string,
): Promise<DoctorCheck[]> {
  const path = installationNpmrc(home);
  const mode = await modeOf(path);
  if (mode === undefined) {
    return await modeOf(accountNpmrc) === undefined
      ? []
      : [
          {
            name: 'npm-settings',
            status: 'info',
            message: `${accountNpmrc} is not read by this installation. Its npm settings go in ${path}`,
          },
        ];
  }
  return [
    (mode & READABLE_BY_OTHERS) === 0
      ? {
          name: 'npm-settings',
          status: 'pass',
          message: `npm reads its settings from ${path}`,
        }
      : {
          name: 'npm-settings',
          status: 'warn',
          message: `${path} can be read by other users, and it may hold a registry token. `
            + `Restrict it with: chmod 600 ${path}`,
        },
  ];
}
