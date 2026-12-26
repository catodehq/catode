import { readFile } from 'node:fs/promises';
import {
  arch,
  cpus,
  totalmem,
} from 'node:os';
import type { Logger } from '@/core/logger';
import { createError } from '@/lib/errors';

export const DEFAULT_CPUINFO_PATH = '/proc/cpuinfo';

export type CpuInfo = {
  arch: string;
  cores: number;
  totalMemory: number;
  cpuDesc?: string;
  hardwareDesc?: string;
  model?: string;
};

export async function getCpuInfo(
  cpuinfoPath: string | undefined,
  logger: Logger,
): Promise<CpuInfo | null> {
  const base: CpuInfo = {
    arch: arch(),
    cores: cpus().length,
    totalMemory: totalmem(),
  };

  const path = cpuinfoPath ?? DEFAULT_CPUINFO_PATH;
  let content: string;
  try {
    content = await readFile(
      path,
      'utf8',
    );
  } catch (error) {
    if (cpuinfoPath !== undefined) {
      throw createError({
        name: 'HostInfoCpuinfoUnreadableError',
        message: `Configured paths.cpuinfo '${path}' could not be read`,
        cause: error,
        metadata: { path },
      });
    }
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return base;
    }
    logger.warn(
      {
        error,
        path,
      },
      'host-info: failed to read cpuinfo source; returning base CPU info',
    );
    return base;
  }

  // First occurrence of each key wins (identical across cores on homogeneous CPUs).
  const sections = parseCpuInfo(content);
  const enriched: CpuInfo = { ...base };
  for (const section of sections) {
    if (enriched.cpuDesc === undefined && section['model name'] !== undefined) {
      enriched.cpuDesc = section['model name'];
    }
    if (enriched.hardwareDesc === undefined && section.hardware !== undefined) {
      enriched.hardwareDesc = section.hardware;
    }
    if (enriched.model === undefined && section.model !== undefined) {
      enriched.model = section.model;
    }
  }
  return enriched;
}

export function parseCpuInfo(content: string): Array<Record<string, string>> {
  return content.split(/\r?\n\r?\n/).map((section) => {
    const out: Record<string, string> = {};
    for (const line of section.split(/\r?\n/)) {
      const match = /^(.+?)\s*:\s+(.+)$/.exec(line.trim());
      if (match) {
        const [
          ,
          key,
          value,
        ] = match;
        out[key!.trim().toLowerCase()] = value!.trim();
      }
    }
    return out;
  });
}
