import getos from 'getos';
import type { Logger } from '@/core/logger';

export type OsInfo = {
  os: string;
  dist?: string;
  codename?: string;
  release?: string;
};

export async function getOsInfo(logger: Logger): Promise<OsInfo | null> {
  return new Promise((resolve) => {
    getos((
      error: Error | null,
      info?: OsInfo,
    ) => {
      if (error || !info) {
        logger.warn(
          { error },
          'host-info: getos failed; OS info unavailable',
        );
        resolve(null);
        return;
      }
      resolve(info);
    });
  });
}
