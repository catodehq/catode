import {
  access,
  readFile,
} from 'node:fs/promises';
import decodeCID from 'sdcard-cid-decode';
import type { CardIdentification } from 'sdcard-cid-decode';
import type { Logger } from '@/core/logger';
import { createError } from '@/lib/errors';

export const DEFAULT_CID_PATH = '/sys/block/mmcblk0/device/cid';

export type SdCardInfo = CardIdentification;

export async function getSdCardInfo(
  cidPath: string | undefined,
  logger: Logger,
): Promise<SdCardInfo | null> {
  const path = cidPath ?? DEFAULT_CID_PATH;
  const configured = cidPath !== undefined;
  try {
    await access(path);
  } catch (error) {
    if (configured) {
      throw createError({
        name: 'HostInfoSdCidUnreadableError',
        message: `Configured paths.cid '${path}' does not exist`,
        cause: error,
        metadata: { path },
      });
    }
    return null; // device absent — common on non-Pi hosts; no log
  }
  try {
    const cid = (await readFile(
      path,
      'utf8',
    )).trim();
    return decodeCID(cid);
  } catch (error) {
    if (configured) {
      throw createError({
        name: 'HostInfoSdCidUnreadableError',
        message: `Configured paths.cid '${path}' could not be read or decoded`,
        cause: error,
        metadata: { path },
      });
    }
    logger.warn(
      {
        err: error,
        path,
      },
      'host-info: SD card CID decode failed',
    );
    return null;
  }
}
