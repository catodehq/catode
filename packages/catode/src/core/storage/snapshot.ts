import {
  copyFile,
  mkdir,
  readFile,
  rename,
  writeFile,
} from 'node:fs/promises';
import { dirname } from 'node:path';
import { createError } from '@/lib/errors';

export async function readSnapshot<T>(path: string): Promise<T | null> {
  try {
    const content = await readFile(
      path,
      'utf8',
    );
    return JSON.parse(content) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw createError({
      name: 'SnapshotReadError',
      component: 'store',
      message: `Failed to read snapshot at '${path}'`,
      cause: error,
      metadata: { path },
    });
  }
}

/** Moves a rejected snapshot aside so the next write can't destroy it. */
export async function quarantineSnapshot(path: string): Promise<string | null> {
  const quarantinePath = `${path}.invalid`;
  try {
    await rename(
      path,
      quarantinePath,
    );
    return quarantinePath;
  } catch {
    return null;
  }
}

export async function keepSnapshotVersion(
  path: string,
  version: number,
): Promise<string> {
  const copyPath = `${path}.v${version}`;
  await copyFile(
    path,
    copyPath,
  );
  return copyPath;
}

export async function writeFileAtomic(
  path: string,
  data: Buffer | Uint8Array | string,
): Promise<void> {
  await mkdir(
    dirname(path),
    { recursive: true },
  );
  const tempPath = `${path}.tmp`;
  await writeFile(
    tempPath,
    data,
  );
  await rename(
    tempPath,
    path,
  );
}

export async function writeSnapshot<T>(
  path: string,
  value: T,
): Promise<void> {
  await writeFileAtomic(
    path,
    JSON.stringify(
      value,
      null,
      2,
    ),
  );
}
