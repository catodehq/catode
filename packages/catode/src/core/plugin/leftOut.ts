import {
  readFile,
  rm,
} from 'node:fs/promises';
import { join } from 'node:path';
import { writeFileAtomic } from '@/core/storage';
import { z } from '@/core/zod';
import { plainMessage } from '@/lib/errors';
import { START_PHASES } from './PluginManager';
import type { StartFailure } from './PluginManager';
import type { Plugin } from './types';

const LEFT_OUT_FILE = 'plugin-start-failures.json';

const leftOutSchema = z.array(z.object({
  plugin: z.string(),
  phase: z.enum(START_PHASES),
  message: z.string(),
  time: z.string(),
}));

/** A plugin the gateway started without, as recorded in `<dataDir>/plugin-start-failures.json`. */
export type LeftOutPlugin = z.infer<typeof leftOutSchema>[number];

type LeaveOutOptions = {
  failure: StartFailure | undefined;
  error: unknown;
  plugins: readonly Plugin[];
  optional: readonly string[];
};

/**
 * The plugins to start again without, after a start failed: the first optional plugin
 * the failure is about, and every optional plugin that depends on a plugin left out.
 * Empty when the failure is not about an optional plugin among `plugins`.
 */
export function pluginsToLeaveOut({
  failure,
  error,
  plugins,
  optional,
}: LeaveOutOptions): LeftOutPlugin[] {
  const candidates = plugins.filter((plugin) => optional.includes(plugin.name));
  const failed = failure?.plugins.find((name) => candidates.some((plugin) => plugin.name === name));
  if (failure === undefined || failed === undefined) {
    return [];
  }
  const time = new Date().toISOString();
  const leftOut: LeftOutPlugin[] = [
    {
      plugin: failed,
      phase: failure.phase,
      message: plainMessage(error),
      time,
    },
  ];
  for (const { plugin: missing } of leftOut) {
    for (const dependent of candidates) {
      if (
        dependent.dependencies?.includes(missing) === true
        && !leftOut.some((entry) => entry.plugin === dependent.name)
      ) {
        leftOut.push({
          plugin: dependent.name,
          phase: 'dependency',
          message: `needs '${missing}', which was left out`,
          time,
        });
      }
    }
  }
  return leftOut;
}

export function describeLeftOut({
  phase,
  message,
}: LeftOutPlugin): string {
  return `left out at the last gateway start (${phase}): ${message}`;
}

const leftOutPath = (dataDir: string): string => join(
  dataDir,
  LEFT_OUT_FILE,
);

/** Writes the record, or removes it when nothing was left out: a missing record reads as empty. */
export async function recordLeftOutPlugins(
  dataDir: string,
  leftOut: readonly LeftOutPlugin[],
): Promise<void> {
  if (leftOut.length === 0) {
    await rm(
      leftOutPath(dataDir),
      { force: true },
    );
    return;
  }
  await writeFileAtomic(
    leftOutPath(dataDir),
    `${JSON.stringify(
      leftOut,
      null,
      2,
    )}\n`,
  );
}

/** What the last gateway start recorded. Empty when there is no readable record. */
export async function readLeftOutPlugins(dataDir: string): Promise<LeftOutPlugin[]> {
  try {
    return leftOutSchema.parse(JSON.parse(await readFile(
      leftOutPath(dataDir),
      'utf8',
    )));
  } catch {
    return [];
  }
}
