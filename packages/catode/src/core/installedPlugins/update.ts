import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Plugin } from '@/core/plugin';
import { createError } from '@/lib/errors';
import { installedVersion } from './load';
import {
  installPlugin,
  notInstalled,
} from './manage';
import type { InstallOptions } from './manage';
import { resolveNpm } from './npm';
import { readRegistry } from './registry';
import type { PluginRegistry } from './registry';

const execFileAsync = promisify(execFile);

/** Where newer plugin versions come from. Tests replace it; everything else passes `npmPluginSource`. */
export type PluginSource = {
  /** The newest published version of a package. */
  latestVersion: (packageName: string) => Promise<string>;
  /** Installs `spec` in place of what is installed; see `installPlugin`. */
  install: (pluginsDir: string, spec: string, options: InstallOptions) => Promise<string>;
};

async function latestVersion(packageName: string): Promise<string> {
  try {
    const npm = await resolveNpm();
    const { stdout } = await execFileAsync(
      npm.command,
      [
        ...npm.prefixArgs,
        'view',
        packageName,
        'version',
        '--json',
      ],
      { env: npm.env },
    );
    const version: unknown = JSON.parse(stdout);
    if (typeof version !== 'string') {
      throw new TypeError('npm view reported no version');
    }
    return version;
  } catch (cause) {
    throw createError({
      name: 'PluginNpmFailedError',
      component: 'plugin',
      message: `npm could not look up the newest version of ${packageName}`,
      cause,
      metadata: { packageName },
    });
  }
}

export const npmPluginSource: PluginSource = {
  latestVersion,
  install: installPlugin,
};

export type PluginUpdate = { packageName: string } & (
  | {
    result: 'updated';
    from: string | undefined;
    to: string;
  }
  | {
    result: 'current';
    version: string;
  }
  | {
    result: 'skipped';
    reason: string;
  }
  | {
    result: 'failed';
    error: string;
  }
);

export type UpdatePluginsOptions = {
  source: PluginSource;
  /** The composer's own plugins; an update that clashes with them is refused. */
  bundled: readonly Plugin[];
  /** Update this package only. */
  only?: string | undefined;
};

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));

async function updateOne(
  pluginsDir: string,
  packageName: string,
  entry: PluginRegistry[string],
  options: UpdatePluginsOptions,
): Promise<PluginUpdate> {
  // Naming a disabled plugin is asking for it; a sweep over all of them is not.
  if (!entry.enabled && options.only === undefined) {
    return {
      packageName,
      result: 'skipped',
      reason: 'disabled',
    };
  }
  // A bare package name follows the newest version; anything more specific was chosen on purpose.
  if (entry.spec !== packageName) {
    return {
      packageName,
      result: 'skipped',
      reason: `pinned to ${entry.spec}`,
    };
  }
  try {
    const from = await installedVersion(
      pluginsDir,
      packageName,
    );
    const latest = await options.source.latestVersion(packageName);
    if (from === latest) {
      return {
        packageName,
        result: 'current',
        version: latest,
      };
    }
    await options.source.install(
      pluginsDir,
      entry.spec,
      {
        bundled: options.bundled,
        enabled: entry.enabled,
      },
    );
    return {
      packageName,
      result: 'updated',
      from,
      to: latest,
    };
  } catch (error) {
    return {
      packageName,
      result: 'failed',
      error: describe(error),
    };
  }
}

/**
 * Brings installed plugins to their newest version. A plugin installed by bare
 * package name is updated; one installed from a version, a tarball or a
 * directory is pinned and skipped. A disabled one is skipped unless it is the
 * one named in `only`, and stays disabled. One plugin failing does not stop the
 * others, and a failed update leaves that plugin as it was.
 */
export async function updateInstalledPlugins(
  pluginsDir: string,
  options: UpdatePluginsOptions,
): Promise<PluginUpdate[]> {
  const registry = await readRegistry(pluginsDir);
  if (options.only !== undefined && registry[options.only] === undefined) {
    throw notInstalled(options.only);
  }
  const names = options.only === undefined ? Object.keys(registry).sort() : [options.only];
  const updates: PluginUpdate[] = [];
  for (const packageName of names) {
    const entry = registry[packageName];
    if (entry !== undefined) {
      updates.push(await updateOne(
        pluginsDir,
        packageName,
        entry,
        options,
      ));
    }
  }
  return updates;
}

function describeUpdate(update: PluginUpdate): string {
  switch (update.result) {
    case 'updated':
      return `${update.from ?? 'unknown version'} -> ${update.to}`;
    case 'current':
      return `${update.version}, already the newest`;
    case 'skipped':
      return `skipped, ${update.reason}`;
    case 'failed':
      return `FAILED  ${update.error}`;
  }
}

/** One line per plugin, names aligned. */
export function formatPluginUpdates(updates: readonly PluginUpdate[]): string[] {
  const width = Math.max(
    0,
    ...updates.map((update) => update.packageName.length),
  );
  return updates.map((update) => `${update.packageName.padEnd(width)}  ${describeUpdate(update)}`);
}
