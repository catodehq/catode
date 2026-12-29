import {
  mkdtemp,
  rm,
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
import { createLogger } from '@/core/logger';
import { createApp } from '@/createApp';
import type { App } from '@/createApp';
import { plugin as devHttpPlugin } from '@/plugins/dev-http';
import { plugin as hostInfoPlugin } from '@/plugins/host-info';
import { plugin as rendererBridgePlugin } from '@/plugins/renderer-bridge';
import { plugin as restApiPlugin } from '@/plugins/rest-api';
import {
  ADDRESSES_BRIDGE_PORT,
  ADDRESSES_DEV_HTTP_PORT,
  ADDRESSES_REST_PORT,
} from '@/test-fixtures/ports';
import type { Address } from './types';
import { plugin as addressesPlugin } from './index';

describe(
  'the plugins that listen',
  () => {
    let dataDir: string;
    let app: App | undefined;

    beforeEach(async () => {
      dataDir = await mkdtemp(join(
        tmpdir(),
        'catode-addresses-',
      ));
    });

    afterEach(async () => {
      await app?.stop('test');
      app = undefined;
      await rm(
        dataDir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    const start = async (config: Record<string, unknown>): Promise<Record<string, Address>> => {
      app = await createApp({
        plugins: [
          hostInfoPlugin,
          addressesPlugin,
          restApiPlugin,
          rendererBridgePlugin,
          devHttpPlugin,
        ],
        configRaw: {
          'data-dir': dataDir,
          'rest-api': {
            host: '127.0.0.1',
            port: ADDRESSES_REST_PORT,
          },
          'renderer-bridge': {
            host: '0.0.0.0',
            port: ADDRESSES_BRIDGE_PORT,
          },
          'dev-http': {
            host: '127.0.0.1',
            port: ADDRESSES_DEV_HTTP_PORT,
          },
          ...config,
        },
        logger: createLogger({ level: 'silent' }),
      });
      await app.start();
      const response = await fetch(`http://127.0.0.1:${ADDRESSES_REST_PORT}/api/v1/addresses`);
      const addresses = await response.json() as Address[];
      return Object.fromEntries(addresses.map((address) => [
        address.name,
        address,
      ]));
    };

    it(
      'each state where they listen, with the host as it is configured and a URL that is ready to use',
      async () => {
        expect(await start({})).toEqual({
          'rest-api:api': {
            name: 'rest-api:api',
            provider: 'rest-api',
            title: 'REST API',
            protocol: 'http',
            host: '127.0.0.1',
            port: ADDRESSES_REST_PORT,
            path: '/api/v1',
            ui: false,
            order: 0,
            url: `http://127.0.0.1:${String(ADDRESSES_REST_PORT)}/api/v1`,
            localOnly: true,
          },
          'renderer-bridge:renderers': {
            name: 'renderer-bridge:renderers',
            provider: 'renderer-bridge',
            title: 'Renderer bridge',
            protocol: 'ws',
            host: '0.0.0.0',
            port: ADDRESSES_BRIDGE_PORT,
            ui: false,
            order: 0,
            url: expect.stringMatching(new RegExp(`^ws://(?!0\\.0\\.0\\.0)[^/]+:${String(ADDRESSES_BRIDGE_PORT)}$`)),
            localOnly: false,
          },
          'dev-http:introspection': {
            name: 'dev-http:introspection',
            provider: 'dev-http',
            title: 'Developer HTTP',
            protocol: 'http',
            host: '127.0.0.1',
            port: ADDRESSES_DEV_HTTP_PORT,
            ui: false,
            order: 0,
            url: `http://127.0.0.1:${String(ADDRESSES_DEV_HTTP_PORT)}`,
            localOnly: true,
          },
        });
      },
    );

    it(
      'state nothing while they are disabled',
      async () => {
        const addresses = await start({
          'renderer-bridge': { enabled: false },
          'dev-http': { enabled: false },
        });
        expect(Object.keys(addresses)).toEqual(['rest-api:api']);
      },
    );
  },
);
