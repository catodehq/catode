import {
  mkdir,
  readFile,
} from 'node:fs/promises';
import {
  join,
  resolve,
} from 'node:path';
import { loadConfigRaw } from '@/core/config';
import { writeFileAtomic } from '@/core/storage';
import { z } from '@/core/zod';
import { createError } from '@/lib/errors';

const DEFAULT_DATA_DIR = './data';

const registrySchema = z.record(
  z.string(),
  z.object({
    spec: z.string(),
    enabled: z.boolean(),
  }),
);

/** Installed plugins by package name. `spec` is what was passed to `plugins install`. */
export type PluginRegistry = z.infer<typeof registrySchema>;

const registryPath = (pluginsDir: string): string => join(
  pluginsDir,
  'plugins.json',
);

const PACKAGE_NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/u;

/** Where every package has its own npm prefix. A name npm would not accept is refused: it becomes a path. */
export const packagesDir = (pluginsDir: string): string => join(
  pluginsDir,
  'packages',
);

export function packageDir(
  pluginsDir: string,
  packageName: string,
): string {
  if (!PACKAGE_NAME.test(packageName)) {
    throw createError({
      name: 'PluginNameInvalidError',
      component: 'plugin',
      message: `'${packageName}' is not a valid package name`,
      metadata: { packageName },
    });
  }
  return join(
    packagesDir(pluginsDir),
    packageName.replace(
      '/',
      '+',
    ),
  );
}

export function dataDirFor(core: { 'data-dir'?: unknown }): string {
  return resolve(typeof core['data-dir'] === 'string' ? core['data-dir'] : DEFAULT_DATA_DIR);
}

/** `plugins-dir` when set, otherwise `<data-dir>/plugins`. */
export function pluginsDirFor(core: {
  'data-dir'?: unknown;
  'plugins-dir'?: unknown;
}): string {
  if (typeof core['plugins-dir'] === 'string') {
    return resolve(core['plugins-dir']);
  }
  return join(
    dataDirFor(core),
    'plugins',
  );
}

export async function resolvePluginsDir(argv: string[]): Promise<string> {
  return pluginsDirFor(await loadConfigRaw({ argv }));
}

export async function resolveDataDir(argv: string[]): Promise<string> {
  return dataDirFor(await loadConfigRaw({ argv }));
}

export async function readRegistry(pluginsDir: string): Promise<PluginRegistry> {
  const path = registryPath(pluginsDir);
  let text: string;
  try {
    text = await readFile(
      path,
      'utf8',
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return {};
    }
    throw error;
  }
  try {
    return registrySchema.parse(JSON.parse(text));
  } catch (error) {
    throw createError({
      name: 'PluginRegistryInvalidError',
      component: 'plugin',
      message: `Installed-plugin registry is not valid: ${path}`,
      cause: error,
      metadata: { path },
    });
  }
}

export async function writeRegistry(
  pluginsDir: string,
  registry: PluginRegistry,
): Promise<void> {
  await mkdir(
    pluginsDir,
    { recursive: true },
  );
  await writeFileAtomic(
    registryPath(pluginsDir),
    `${JSON.stringify(
      registry,
      null,
      2,
    )}\n`,
  );
}
