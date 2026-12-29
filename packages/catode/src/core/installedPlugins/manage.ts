import { execFile } from 'node:child_process';
import {
  existsSync,
  statSync,
} from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import {
  join,
  resolve,
} from 'node:path';
import { promisify } from 'node:util';
import type { Plugin } from '@/core/plugin';
import { createError } from '@/lib/errors';
import {
  findHostRoot,
  HOST_PACKAGE,
  hostVersion,
} from './host';
import {
  findClash,
  importPlugin,
  inspectInstalledPlugins,
} from './load';
import {
  resolveNpm,
  runNpmIn,
} from './npm';
import {
  packageDir,
  packagesDir,
  readRegistry,
  writeRegistry,
} from './registry';

const execFileAsync = promisify(execFile);

// Beside the final directories, so the relative links npm writes stay valid after the move.
const STAGE_PREFIX = '.stage-';
const ABANDONED_STAGE_MS = 3_600_000;
const TARBALL_SUFFIX = '.tgz';

const isLocalPath = (spec: string): boolean => spec.startsWith('.') || spec.startsWith('/') || existsSync(spec);

const isLocalDirectory = (path: string): boolean => existsSync(path) && statSync(path).isDirectory();

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// A stage outlives its install only when the process was killed.
async function removeAbandonedStages(dir: string): Promise<void> {
  for (const name of await readdir(dir)) {
    const path = join(
      dir,
      name,
    );
    const modified = name.startsWith(STAGE_PREFIX) ? (await stat(path).catch(() => undefined))?.mtimeMs : undefined;
    if (modified !== undefined && Date.now() - modified > ABANDONED_STAGE_MS) {
      await rm(
        path,
        {
          recursive: true,
          force: true,
        },
      );
    }
  }
}

async function createStage(pluginsDir: string): Promise<string> {
  const dir = packagesDir(pluginsDir);
  await mkdir(
    dir,
    { recursive: true },
  );
  await removeAbandonedStages(dir);
  const stage = await mkdtemp(join(
    dir,
    STAGE_PREFIX,
  ));
  // The host is a `file:` dependency so npm links it and checks the plugin's peer range against the running version.
  await writeFile(
    join(
      stage,
      'package.json',
    ),
    `${JSON.stringify(
      {
        name: 'catode-installed-plugin',
        private: true,
        dependencies: { [HOST_PACKAGE]: `file:${await findHostRoot()}` },
      },
      null,
      2,
    )}\n`,
  );
  return stage;
}

// What npm and the package's scripts wrote, for the message of a run that failed.
const outputOf = (cause: unknown): string => {
  const {
    stdout,
    stderr,
  } = (cause ?? {}) as {
    stdout?: unknown;
    stderr?: unknown;
  };
  return [
    stdout,
    stderr,
  ]
    .flatMap((text) => (typeof text === 'string' && text.trim() !== '' ? [text.trim()] : []))
    .join('\n');
};

/**
 * A local source is kept as a tarball inside the prefix: a real copy that honours `files` and
 * does not depend on the original. Returns the tarball's path. What npm prints is not read:
 * the package's `prepack` and `prepare` scripts print to the same stream.
 */
async function pack(
  prefix: string,
  source: string,
): Promise<string> {
  try {
    const npm = await resolveNpm();
    await execFileAsync(
      npm.command,
      [
        ...npm.prefixArgs,
        'pack',
        source,
        '--pack-destination',
        prefix,
      ],
      {
        env: npm.env,
        maxBuffer: Infinity,
      },
    );
  } catch (cause) {
    throw createError({
      name: 'PluginNpmFailedError',
      component: 'plugin',
      message: `npm pack ${source} failed:\n${outputOf(cause) || describe(cause)}`,
      cause,
      metadata: { source },
    });
  }
  const tarballs = (await readdir(prefix)).filter((name) => name.endsWith(TARBALL_SUFFIX));
  const [
    tarball,
    ...more
  ] = tarballs;
  if (tarball === undefined || more.length > 0) {
    throw createError({
      name: 'PluginNpmFailedError',
      component: 'plugin',
      message: `npm pack ${source} wrote ${String(tarballs.length)} tarballs where one was expected`,
      metadata: {
        source,
        tarballs,
      },
    });
  }
  return join(
    prefix,
    tarball,
  );
}

async function npmInstall(
  prefix: string,
  installable: string,
): Promise<void> {
  try {
    await runNpmIn(
      prefix,
      [
        'install',
        installable,
      ],
    );
  } catch (cause) {
    throw createError({
      name: 'PluginNpmFailedError',
      component: 'plugin',
      message: `${describe(cause)}. A peer dependency conflict on ${HOST_PACKAGE} in npm's output means `
        + `the plugin does not support catode ${await hostVersion()}.`,
      cause,
      metadata: { installable },
    });
  }
}

async function installedPackageName(
  prefix: string,
  spec: string,
): Promise<string> {
  const manifest = JSON.parse(await readFile(
    join(
      prefix,
      'package.json',
    ),
    'utf8',
  )) as { dependencies?: Record<string, string> };
  const [
    packageName,
    ...more
  ] = Object.keys(manifest.dependencies ?? {}).filter((name) => name !== HOST_PACKAGE);
  if (packageName === undefined || more.length > 0) {
    throw createError({
      name: 'PluginInstallUnresolvedError',
      component: 'plugin',
      message: `npm installed '${spec}' but it is unclear which package that added`,
      metadata: { spec },
    });
  }
  return packageName;
}

async function replaceDirectory(
  staged: string,
  target: string,
): Promise<void> {
  const displaced = `${staged}.displaced`;
  const hadTarget = await rename(
    target,
    displaced,
  ).then(
    () => true,
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') {
        return false;
      }
      throw error;
    },
  );
  try {
    await rename(
      staged,
      target,
    );
  } catch (error) {
    if (hadTarget) {
      await rename(
        displaced,
        target,
      );
    }
    throw error;
  }
  await rm(
    displaced,
    {
      recursive: true,
      force: true,
    },
  );
}

export function notInstalled(packageName: string): Error {
  return createError({
    name: 'PluginNotInstalledError',
    component: 'plugin',
    message: `No installed plugin named '${packageName}'`,
    metadata: { packageName },
  });
}

export type InstallOptions = {
  /** Symlink a local directory instead of copying it, so a rebuild is picked up on restart. */
  link?: boolean;
  /** The composer's own plugins; a package that clashes with them is refused. */
  bundled?: readonly Plugin[];
  /** False keeps the plugin disabled, for replacing one that is. */
  enabled?: boolean;
};

/**
 * Installs an npm spec (name, name@version, tarball, directory) and enables it
 * unless told otherwise.
 * Returns the package name. Every package gets an npm prefix of its own, built
 * in a staging directory and moved into place only once the plugin has loaded
 * and clashes with nothing; a failed install leaves what was there untouched.
 */
export async function installPlugin(
  pluginsDir: string,
  spec: string,
  options: InstallOptions = {},
): Promise<string> {
  const source = isLocalPath(spec) ? resolve(spec) : spec;
  const others = await inspectInstalledPlugins(
    pluginsDir,
    options.bundled,
  );
  const stage = await createStage(pluginsDir);
  try {
    // npm symlinks a directory, which is what `link` asks for.
    const linked = options.link === true && isLocalDirectory(source);
    const tarball = isLocalPath(spec) && !linked
      ? await pack(
          stage,
          source,
        )
      : undefined;
    await npmInstall(
      stage,
      tarball ?? source,
    );
    const packageName = await installedPackageName(
      stage,
      spec,
    );
    const clash = findClash(
      await importPlugin(
        stage,
        packageName,
      ),
      [
        ...(options.bundled ?? []),
        ...others.flatMap((entry) => (entry.plugin === undefined || entry.packageName === packageName ? [] : [entry.plugin])),
      ],
    );
    if (clash !== undefined) {
      throw createError({
        name: 'PluginClashError',
        component: 'plugin',
        message: `Package '${packageName}' cannot be installed: ${clash}`,
        metadata: { packageName },
      });
    }
    await replaceDirectory(
      stage,
      packageDir(
        pluginsDir,
        packageName,
      ),
    );
    await writeRegistry(
      pluginsDir,
      {
        ...await readRegistry(pluginsDir),
        [packageName]: {
          spec: source,
          enabled: options.enabled ?? true,
        },
      },
    );
    return packageName;
  } finally {
    await rm(
      stage,
      {
        recursive: true,
        force: true,
      },
    );
  }
}

/** Deletes the package's prefix. No npm involved, so it works for a plugin npm would no longer touch. */
export async function removePlugin(
  pluginsDir: string,
  packageName: string,
): Promise<void> {
  const {
    [packageName]: removed,
    ...rest
  } = await readRegistry(pluginsDir);
  if (removed === undefined) {
    throw notInstalled(packageName);
  }
  await rm(
    packageDir(
      pluginsDir,
      packageName,
    ),
    {
      recursive: true,
      force: true,
    },
  );
  await writeRegistry(
    pluginsDir,
    rest,
  );
}

export async function setPluginEnabled(
  pluginsDir: string,
  packageName: string,
  enabled: boolean,
): Promise<void> {
  const registry = await readRegistry(pluginsDir);
  const entry = registry[packageName];
  if (entry === undefined) {
    throw notInstalled(packageName);
  }
  await writeRegistry(
    pluginsDir,
    {
      ...registry,
      [packageName]: {
        ...entry,
        enabled,
      },
    },
  );
}
