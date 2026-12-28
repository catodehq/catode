import {
  mkdtemp,
  rm,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import type {
  AddressInfo,
  Server,
} from 'node:net';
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
import { createLogger } from '@/core/logger';
import { createApp } from '@/createApp';
import { isAppError } from '@/lib/errors';
import { plugin as addressesPlugin } from '@/plugins/addresses';
import { plugin as hostInfoPlugin } from '@/plugins/host-info';
import { plugin as restApiPlugin } from '@/plugins/rest-api';
import { trackIntervals } from '@/test-fixtures/trackIntervals';

describe(
  'a gateway that fails to start',
  () => {
    let dataDir: string;
    let occupied: Server;

    beforeEach(async () => {
      dataDir = await mkdtemp(join(
        tmpdir(),
        'catode-gateway-',
      ));
      occupied = createServer();
      await new Promise<void>((listening) => {
        occupied.listen(
          0,
          '127.0.0.1',
          listening,
        );
      });
    });

    afterEach(async () => {
      vi.restoreAllMocks();
      await new Promise((closed) => {
        occupied.close(closed);
      });
      await rm(
        dataDir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'leaves no timer behind when the REST port is taken',
      async () => {
        const {
          started,
          cleared,
        } = trackIntervals();

        const app = await createApp({
          plugins: [
            hostInfoPlugin,
            addressesPlugin,
            restApiPlugin,
          ],
          configRaw: {
            'data-dir': dataDir,
            'rest-api': {
              host: '127.0.0.1',
              port: (occupied.address() as AddressInfo).port,
            },
          },
          logger: createLogger({ level: 'silent' }),
        });

        await expect(app.start()).rejects.toSatisfy((error) => isAppError(error)
          && error.component === 'plugin:rest-api');
        expect(started.length).toBeGreaterThan(0);
        expect(started.filter((timer) => !cleared.includes(timer))).toEqual([]);
      },
    );
  },
);
