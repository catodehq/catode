import {
  readFile,
  rm,
} from 'node:fs/promises';
import { join } from 'node:path';
import { writeFileAtomic } from '@/core/storage';
import { z } from '@/core/zod';
import { plainMessage } from '@/lib/errors';
import { START_PHASES } from './PluginManager';
import type { FailedStart } from './PluginManager';
import type { Plugin } from './types';

const START_FAILURES_FILE = 'plugin-start-failures.json';

const startFailuresSchema = z.array(z.object({
  plugin: z.string(),
  phase: z.enum(START_PHASES),
  message: z.string(),
  time: z.string(),
}));

/** A plugin the gateway started without, as recorded in `<dataDir>/plugin-start-failures.json`. */
export type PluginStartFailure = z.infer<typeof startFailuresSchema>[number];

type PluginStartFailuresOptions = {
  failedStart: FailedStart | undefined;
  error: unknown;
  plugins: readonly Plugin[];
  optional: readonly string[];
};

/**
 * One entry per plugin to start again without, after a start failed: the first optional plugin
 * the failure is about, and every optional plugin that depends on a plugin with an entry.
 * Empty when the failure is not about an optional plugin among `plugins`.
 */
export function pluginStartFailures({
  failedStart,
  error,
  plugins,
  optional,
}: PluginStartFailuresOptions): PluginStartFailure[] {
  const candidates = plugins.filter((plugin) => optional.includes(plugin.name));
  const failed = failedStart?.plugins.find((name) => candidates.some((plugin) => plugin.name === name));
  if (failedStart === undefined || failed === undefined) {
    return [];
  }
  const time = new Date().toISOString();
  const startFailures: PluginStartFailure[] = [
    {
      plugin: failed,
      phase: failedStart.phase,
      message: plainMessage(error),
      time,
    },
  ];
  for (const { plugin: missing } of startFailures) {
    for (const dependent of candidates) {
      if (
        dependent.dependencies?.includes(missing) === true
        && !startFailures.some((entry) => entry.plugin === dependent.name)
      ) {
        startFailures.push({
          plugin: dependent.name,
          phase: 'dependency',
          message: `needs '${missing}', which was left out`,
          time,
        });
      }
    }
  }
  return startFailures;
}

export function describeStartFailure({
  phase,
  message,
}: PluginStartFailure): string {
  return `left out at the last gateway start (${phase}): ${message}`;
}

const startFailuresPath = (dataDir: string): string => join(
  dataDir,
  START_FAILURES_FILE,
);

/** Writes the record, or removes it when nothing was left out: a missing record reads as empty. */
export async function recordPluginStartFailures(
  dataDir: string,
  startFailures: readonly PluginStartFailure[],
): Promise<void> {
  if (startFailures.length === 0) {
    await rm(
      startFailuresPath(dataDir),
      { force: true },
    );
    return;
  }
  await writeFileAtomic(
    startFailuresPath(dataDir),
    `${JSON.stringify(
      startFailures,
      null,
      2,
    )}\n`,
  );
}

/** What the last gateway start recorded. Empty when there is no readable record. */
export async function readPluginStartFailures(dataDir: string): Promise<PluginStartFailure[]> {
  try {
    return startFailuresSchema.parse(JSON.parse(await readFile(
      startFailuresPath(dataDir),
      'utf8',
    )));
  } catch {
    return [];
  }
}
