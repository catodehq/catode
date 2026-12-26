import { readFile } from 'node:fs/promises';
import { plainMessage } from '@/lib/errors';
import type { PluginCheckResult } from './types';

/** A plugin check over config keys that name files: `fail` when a set one cannot be read. A key whose value is `undefined` is not checked. */
export async function checkFilesReadable(files: Record<string, string | undefined>): Promise<PluginCheckResult> {
  const set = Object.entries(files).filter((entry): entry is [string, string] => entry[1] !== undefined);
  if (set.length === 0) {
    return {
      status: 'ok',
      message: `${Object.keys(files).join(', ')} not set`,
    };
  }
  const unreadable = (await Promise.all(set.map(readFailure))).filter((failure) => failure !== undefined);
  return unreadable.length > 0
    ? {
        status: 'fail',
        message: unreadable.join('; '),
      }
    : {
        status: 'ok',
        message: `${set.map(([key]) => key).join(', ')} readable`,
      };
}

async function readFailure([
  key,
  path,
]: [string, string,
]): Promise<string | undefined> {
  try {
    await readFile(path);
    return undefined;
  } catch (error) {
    const reason = (error as NodeJS.ErrnoException).code ?? plainMessage(error);
    return `${key} '${path}' cannot be read (${reason})`;
  }
}
