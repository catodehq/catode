import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import satisfies from 'semver/functions/satisfies.js';
import { BUILTIN_TOOL_NAMES } from '@/cli/builtinToolNames';
import {
  isValidPluginName,
  PLUGIN_NAME_RULE,
} from '@/core/plugin';
import type { Plugin } from '@/core/plugin';
import {
  ACTION_NAME_RULE,
  apiNames,
  invalidActionName,
  RESERVED_API_NAMES,
} from '@/core/resource';
import { createError } from '@/lib/errors';
import {
  assertLinkedPluginUsesHost,
  ensureHostLink,
  HOST_PACKAGE,
  hostVersion,
  importFromPrefix,
} from './host';
import {
  packageDir,
  readRegistry,
  resolvePluginsDir,
} from './registry';

export type InstalledPlugin = {
  /** npm package name. */
  packageName: string;
  spec: string;
  enabled: boolean;
  version?: string;
  /** Present when the package is enabled and loaded. */
  plugin?: Plugin;
  /** Present when the package is enabled and could not be loaded. */
  error?: string;
};

export type PluginLoadFailure = {
  packageName: string;
  error: string;
};

// Every CLI verb a plugin ends up owning: its tools, plus the one generated per resource.
const cliNames = (plugin: Plugin): string[] => [
  ...(plugin.tools ?? []).map((tool) => tool.name),
  ...(plugin.resources ?? []).map((resource) => resource.name),
];

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));

type PackageManifest = {
  version?: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

async function readManifest(
  prefix: string,
  packageName: string,
): Promise<PackageManifest | undefined> {
  try {
    return JSON.parse(await readFile(
      join(
        prefix,
        'node_modules',
        packageName,
        'package.json',
      ),
      'utf8',
    )) as PackageManifest;
  } catch {
    return undefined;
  }
}

export async function installedVersion(
  pluginsDir: string,
  packageName: string,
): Promise<string | undefined> {
  return (await readManifest(
    packageDir(
      pluginsDir,
      packageName,
    ),
    packageName,
  ))?.version;
}

/**
 * npm checks the peer range when a plugin is installed; this checks it again on
 * every load, because the service can be upgraded underneath an installed plugin.
 * A regular dependency on the host is refused too: npm may nest a private copy.
 */
async function assertHostCompatible(
  packageName: string,
  manifest: PackageManifest | undefined,
): Promise<void> {
  const version = await hostVersion();
  const range = manifest?.peerDependencies?.[HOST_PACKAGE];
  let problem: string | undefined;
  if (manifest?.dependencies?.[HOST_PACKAGE] !== undefined) {
    problem = `lists ${HOST_PACKAGE} as a dependency; it must be a peer dependency`;
  } else if (range === undefined) {
    problem = `does not declare ${HOST_PACKAGE} as a peer dependency`;
  } else if (!satisfies(
    version,
    range,
    { includePrerelease: true },
  )) {
    problem = `needs ${HOST_PACKAGE} ${range}, but this is ${version}`;
  }
  if (problem !== undefined) {
    throw createError({
      name: 'PluginIncompatibleError',
      component: 'plugin',
      message: `Package '${packageName}' ${problem}`,
      metadata: {
        packageName,
        version,
      },
    });
  }
}

/**
 * Imports the plugin installed under `prefix`. Its entry module must export the
 * plugin object as `plugin`. Nothing is imported from a package that is not
 * compatible with this service.
 */
export async function importPlugin(
  prefix: string,
  packageName: string,
): Promise<Plugin> {
  await assertHostCompatible(
    packageName,
    await readManifest(
      prefix,
      packageName,
    ),
  );
  await ensureHostLink(prefix);
  await assertLinkedPluginUsesHost(
    prefix,
    packageName,
  );
  const module = await importFromPrefix(
    prefix,
    packageName,
  ) as { plugin?: unknown };
  const candidate = module.plugin as { name?: unknown } | undefined;
  if (typeof candidate !== 'object' || candidate === null || typeof candidate.name !== 'string' || candidate.name === '') {
    throw createError({
      name: 'PluginExportMissingError',
      component: 'plugin',
      message: `Package '${packageName}' does not export a catode plugin as 'plugin'`,
      metadata: { packageName },
    });
  }
  if (!isValidPluginName(candidate.name)) {
    throw createError({
      name: 'PluginNameInvalidError',
      component: 'plugin',
      message: `Package '${packageName}' names its plugin '${candidate.name}': ${PLUGIN_NAME_RULE}`,
      metadata: {
        packageName,
        plugin: candidate.name,
      },
    });
  }
  return candidate as Plugin;
}

/** Why `plugin` cannot join `others`, if it cannot: a reused plugin name, CLI verb or REST path. */
export function findClash(
  plugin: Plugin,
  others: readonly Plugin[],
): string | undefined {
  if (others.some((other) => other.name === plugin.name)) {
    return `plugin name '${plugin.name}' is already taken`;
  }
  const takenCliNames = new Set([
    ...BUILTIN_TOOL_NAMES,
    ...others.flatMap(cliNames),
  ]);
  const clash = cliNames(plugin).find((name) => takenCliNames.has(name));
  if (clash !== undefined) {
    return `CLI name '${clash}' is already taken`;
  }
  const takenApiNames = new Set([
    ...RESERVED_API_NAMES,
    ...others.flatMap(apiNames),
  ]);
  const apiClash = apiNames(plugin).find((name) => takenApiNames.has(name));
  if (apiClash !== undefined) {
    return `REST path '/${apiClash}' is already taken`;
  }
  for (const resource of plugin.resources ?? []) {
    const action = invalidActionName(resource);
    if (action !== undefined) {
      return `resource '${resource.name}' declares action '${action}': ${ACTION_NAME_RULE}`;
    }
  }
  return undefined;
}

/**
 * Every installed package and how it fared. Disabled packages are never imported.
 * `bundled` is the composer's own set; an installed plugin that clashes with it,
 * or with one installed before it, gets an `error` and no `plugin`.
 */
export async function inspectInstalledPlugins(
  pluginsDir: string,
  bundled: readonly Plugin[] = [],
): Promise<InstalledPlugin[]> {
  const registry = await readRegistry(pluginsDir);
  const names = Object.keys(registry).sort();

  const installed: InstalledPlugin[] = [];
  const accepted: Plugin[] = [];
  for (const packageName of names) {
    const {
      spec,
      enabled,
    } = registry[packageName] ?? {
      spec: '',
      enabled: false,
    };
    const entry: InstalledPlugin = {
      packageName,
      spec,
      enabled,
    };
    try {
      const prefix = packageDir(
        pluginsDir,
        packageName,
      );
      const version = (await readManifest(
        prefix,
        packageName,
      ))?.version;
      if (version !== undefined) {
        entry.version = version;
      }
      if (enabled) {
        const plugin = await importPlugin(
          prefix,
          packageName,
        );
        // A caller may pass a set that already contains the installed plugins themselves.
        const clash = findClash(
          plugin,
          [
            ...bundled.filter((other) => other !== plugin && !accepted.includes(other)),
            ...accepted,
          ],
        );
        if (clash === undefined) {
          entry.plugin = plugin;
          accepted.push(plugin);
        } else {
          entry.error = clash;
        }
      }
    } catch (error) {
      entry.error = describe(error);
    }
    installed.push(entry);
  }
  return installed;
}

export type LoadInstalledPluginsOptions = {
  argv: string[];
  /** Plugins the composer already has; an installed plugin may not reuse their names or CLI verbs. */
  bundled?: readonly Plugin[];
};

/**
 * The enabled plugins installed in the plugins directory, for a composer to add
 * to its own set. Never throws: a plugin that cannot be loaded is reported in
 * `failures` and left out, so one bad package cannot keep the service from starting.
 */
export async function loadInstalledPlugins(options: LoadInstalledPluginsOptions): Promise<{
  plugins: Plugin[];
  failures: PluginLoadFailure[];
}> {
  let installed: InstalledPlugin[];
  try {
    installed = await inspectInstalledPlugins(
      await resolvePluginsDir(options.argv),
      options.bundled,
    );
  } catch (error) {
    return {
      plugins: [],
      failures: [
        {
          packageName: '*',
          error: describe(error),
        },
      ],
    };
  }
  return {
    plugins: installed.flatMap((entry) => (entry.plugin === undefined ? [] : [entry.plugin])),
    failures: installed.flatMap((entry) => (entry.error === undefined
      ? []
      : [
          {
            packageName: entry.packageName,
            error: entry.error,
          },
        ])),
  };
}
