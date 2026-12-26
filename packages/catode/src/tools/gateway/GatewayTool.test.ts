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
import { plugin as restApiPlugin } from '@/plugins/rest-api';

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
        const started: unknown[] = [];
        const cleared: unknown[] = [];
        const realSetInterval = globalThis.setInterval;
        const realClearInterval = globalThis.clearInterval;
        vi.spyOn(
          globalThis,
          'setInterval',
        ).mockImplementation(((...args: Parameters<typeof setInterval>) => {
          const timer = realSetInterval(...args);
          started.push(timer);
          return timer;
        }) as typeof setInterval);
        vi.spyOn(
          globalThis,
          'clearInterval',
        ).mockImplementation((timer) => {
          cleared.push(timer);
          realClearInterval(timer);
        });

        const app = await createApp({
          plugins: [restApiPlugin],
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
