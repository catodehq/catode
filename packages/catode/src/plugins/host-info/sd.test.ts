import {
  mkdtemp,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { Logger } from '@/core/logger';
import { getSdCardInfo } from './sd';

const SD_CID = '035344534333324780e0d9b72b0115e3';
const EMMC_CID = '150100424a5444345203d82bfebb2800';

describe(
  'getSdCardInfo',
  () => {
    let dir: string;
    let cidPath: string;
    const warn = vi.fn();
    const logger = { warn } as unknown as Logger;

    const device = async (
      cid: string,
      type?: string,
    ): Promise<void> => {
      await writeFile(
        cidPath,
        `${cid}\n`,
      );
      if (type !== undefined) {
        await writeFile(
          join(
            dir,
            'type',
          ),
          `${type}\n`,
        );
      }
    };

    beforeEach(async () => {
      dir = await mkdtemp(join(
        tmpdir(),
        'catode-sd-',
      ));
      cidPath = join(
        dir,
        'cid',
      );
      warn.mockReset();
    });

    afterEach(async () => {
      await rm(
        dir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'decodes the CID of an SD card',
      async () => {
        await device(
          SD_CID,
          'SD',
        );
        expect(await getSdCardInfo(
          cidPath,
          logger,
        )).toMatchObject({
          manufacturer: 'SanDisk',
          oemId: 'SD',
          productName: 'SC32G',
          productRevision: '8.0',
          serialNumber: 3_772_364_587,
          manufactureDate: '05/2017',
        });
      },
    );

    it(
      'decodes a CID that has no type file beside it',
      async () => {
        await device(SD_CID);
        expect(await getSdCardInfo(
          cidPath,
          logger,
        )).toMatchObject({ productName: 'SC32G' });
      },
    );

    it(
      'reports no SD card for an eMMC, without a warning',
      async () => {
        await device(
          EMMC_CID,
          'MMC',
        );
        expect(await getSdCardInfo(
          cidPath,
          logger,
        )).toBeNull();
        expect(warn).not.toHaveBeenCalled();
      },
    );

    it(
      'refuses a configured path that does not exist',
      async () => {
        await expect(getSdCardInfo(
          join(
            dir,
            'missing',
          ),
          logger,
        )).rejects.toMatchObject({ name: 'HostInfoSdCidUnreadableError' });
      },
    );
  },
);
