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
} from 'vitest';
import { checkFilesReadable } from './checkFilesReadable';

describe(
  'checkFilesReadable',
  () => {
    let dir: string;
    let readable: string;

    beforeEach(async () => {
      dir = await mkdtemp(join(
        tmpdir(),
        'catode-check-files-',
      ));
      readable = join(
        dir,
        'ca.pem',
      );
      await writeFile(
        readable,
        'pem',
      );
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
      'is ok and names the keys when none is set',
      async () => {
        expect(await checkFilesReadable({
          'tls.ca': undefined,
          'tls.key': undefined,
        })).toEqual({
          status: 'ok',
          message: 'tls.ca, tls.key not set',
        });
      },
    );

    it(
      'is ok when every set file can be read, and leaves unset keys out',
      async () => {
        expect(await checkFilesReadable({
          'tls.ca': readable,
          'tls.cert': undefined,
          'tls.key': readable,
        })).toEqual({
          status: 'ok',
          message: 'tls.ca, tls.key readable',
        });
      },
    );

    it(
      'fails with the key, the path and the error code of every set file that cannot be read',
      async () => {
        const missing = join(
          dir,
          'missing.pem',
        );

        expect(await checkFilesReadable({
          'tls.ca': missing,
          'tls.cert': readable,
          'tls.key': dir,
        })).toEqual({
          status: 'fail',
          message: `tls.ca '${missing}' cannot be read (ENOENT); tls.key '${dir}' cannot be read (EISDIR)`,
        });
      },
    );
  },
);
