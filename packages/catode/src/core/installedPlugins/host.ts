import {
  mkdir,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
} from 'node:fs/promises';
import {
  dirname,
  join,
} from 'node:path';
import {
  fileURLToPath,
  pathToFileURL,
} from 'node:url';
import { writeFileAtomic } from '@/core/storage';
import { createError } from '@/lib/errors';

export const HOST_PACKAGE = '@catode/catode';
const IMPORTER_FILE = 'import.mjs';
const IMPORTER_SOURCE = 'export const importPlugin = (name) => import(name);\n';

export async function findHostRoot(): Promise<string> {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (;;) {
    try {
      const manifest = JSON.parse(await readFile(
        join(
          dir,
          'package.json',
        ),
        'utf8',
      )) as { name?: string };
      if (manifest.name === HOST_PACKAGE) {
        return dir;
      }
    } catch {
      // no manifest at this level
    }
    const parent = dirname(dir);
    if (parent === dir) {
      throw createError({
        name: 'PluginHostNotFoundError',
        component: 'plugin',
        message: `Could not locate the ${HOST_PACKAGE} package this process runs from`,
      });
    }
    dir = parent;
  }
}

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

export async function hostVersion(): Promise<string> {
  const manifest = JSON.parse(await readFile(
    join(
      await findHostRoot(),
      'package.json',
    ),
    'utf8',
  )) as { version: string };
  return manifest.version;
}

/**
 * Makes sure the plugin installed under `prefix` resolves `@catode/catode` to
 * the running service, never to a second copy: one framework instance means one
 * `zod`, one error brand. npm creates this link itself (the host is a `file:`
 * dependency of every prefix), so this only repairs: it writes nothing when the
 * link is already right, and swaps it in with a rename when it is not. Several
 * processes (gateway, `catode webui`) run it at the same time.
 */
export async function ensureHostLink(prefix: string): Promise<void> {
  const scope = join(
    prefix,
    'node_modules',
    '@catode',
  );
  const link = join(
    scope,
    'catode',
  );
  const host = await findHostRoot();

  if (!await samePath(
    link,
    host,
  )) {
    await mkdir(
      scope,
      { recursive: true },
    );
    const staged = `${link}.${process.pid.toString()}.staged`;
    await rm(
      staged,
      {
        recursive: true,
        force: true,
      },
    );
    await symlink(
      host,
      staged,
      'dir',
    );
    try {
      await rename(
        staged,
        link,
      );
    } catch {
      // A real directory is in the way (a copied host); a rename cannot replace it.
      await rm(
        link,
        {
          recursive: true,
          force: true,
        },
      );
      await rename(
        staged,
        link,
      );
    }
  }

  const importer = join(
    prefix,
    IMPORTER_FILE,
  );
  const current = await readFile(
    importer,
    'utf8',
  ).catch(() => null);
  if (current !== IMPORTER_SOURCE) {
    await writeFileAtomic(
      importer,
      IMPORTER_SOURCE,
    );
  }
}

/** Imports through a module inside `prefix`, so the package name resolves from there. */
export async function importFromPrefix(
  prefix: string,
  packageName: string,
): Promise<unknown> {
  const importer = await import(pathToFileURL(join(
    prefix,
    IMPORTER_FILE,
  )).href) as { importPlugin: (name: string) => Promise<unknown> };
  return importer.importPlugin(packageName);
}
