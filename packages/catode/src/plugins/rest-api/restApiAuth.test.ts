import {
  createHash,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { plugin as authPlugin } from '@/plugins/auth';
import { plugin as channelsPlugin } from '@/plugins/channels';
import { plugin as managedChannelsPlugin } from '@/plugins/managed-channels';
import { pairAccessClient } from '@/test-fixtures/pairAccessClient';
import { buildServer } from './runtime';

const REMOTE = '203.0.113.5';
const sample = {
  name: 'news',
  url: 'https://example.com/news',
};

function bearer(secret: string): Record<string, string> {
  return { authorization: `Bearer ${secret}` };
}

async function setup(authEnabled: boolean): Promise<{
  harness: TestHarness;
  api: Awaited<ReturnType<typeof buildServer>>;
}> {
  const harness = await createTestHarness({
    prefix: 'catode-restapi-auth-',
    plugins: [
      channelsPlugin,
      managedChannelsPlugin,
      authPlugin,
    ],
    ...(authEnabled ? { configRaw: { auth: { enabled: true } } } : {}),
    deviceName: 'auth-test-host',
  });
  harness.settings.registerCommands(harness.commands);
  await channelsPlugin.onRegister?.(harness.pluginContextFor('channels'));
  await managedChannelsPlugin.onRegister?.(harness.pluginContextFor('managed-channels'));
  await authPlugin.onRegister?.(harness.pluginContextFor('auth'));
  const api = await buildServer(
    harness.pluginContextFor('rest-api'),
    {
      host: '127.0.0.1',
      port: 0,
      cors: false,
      trustProxy: [],
    },
  );
  return {
    harness,
    api,
  };
}

async function setupTrustProxy(trustProxy: string[]): Promise<{
  harness: TestHarness;
  api: Awaited<ReturnType<typeof buildServer>>;
}> {
  const harness = await createTestHarness({
    prefix: 'catode-restapi-tp-',
    plugins: [
      channelsPlugin,
      managedChannelsPlugin,
      authPlugin,
    ],
    configRaw: {
      auth: {
        enabled: true,
        trustedNetworks: { admin: ['10.9.9.9/32'] },
      },
    },
    deviceName: 'tp-test',
  });
  await channelsPlugin.onRegister?.(harness.pluginContextFor('channels'));
  await managedChannelsPlugin.onRegister?.(harness.pluginContextFor('managed-channels'));
  await authPlugin.onRegister?.(harness.pluginContextFor('auth'));
  const api = await buildServer(
    harness.pluginContextFor('rest-api'),
    {
      host: '127.0.0.1',
      port: 0,
      cors: false,
      trustProxy,
    },
  );
  return {
    harness,
    api,
  };
}

describe(
  'rest-api auth enforcement',
  () => {
    let harness: TestHarness | undefined;
    let api: Awaited<ReturnType<typeof buildServer>> | undefined;

    beforeEach(() => {
      harness = undefined;
      api = undefined;
    });

    afterEach(async () => {
      if (api) {
        await api.close();
      }
      if (harness) {
        await harness.cleanup();
      }
    });

    it(
      'auth disabled: routes are open (no credentials needed)',
      async () => {
        const s = await setup(false);
        harness = s.harness;
        api = s.api;
        const response = await api.inject({
          method: 'POST',
          url: '/api/v1/managed-channels',
          payload: sample,
          remoteAddress: REMOTE,
        });
        expect(response.statusCode).toBe(201);
      },
    );

    it(
      'enabled + no credentials from a remote address → 401',
      async () => {
        const s = await setup(true);
        harness = s.harness;
        api = s.api;
        const response = await api.inject({
          method: 'GET',
          url: '/api/v1/managed-channels',
          remoteAddress: REMOTE,
        });
        expect(response.statusCode).toBe(401);
        const body = response.json() as { error: { statusCode: number } };
        expect(body.error.statusCode).toBe(401);
      },
    );

    it(
      'viewer can read but not mutate',
      async () => {
        const s = await setup(true);
        harness = s.harness;
        api = s.api;
        const token = await pairAccessClient(
          harness,
          'viewer',
        );
        const read = await api.inject({
          method: 'GET',
          url: '/api/v1/managed-channels',
          headers: bearer(token),
          remoteAddress: REMOTE,
        });
        expect(read.statusCode).toBe(200);
        const write = await api.inject({
          method: 'POST',
          url: '/api/v1/managed-channels',
          payload: sample,
          headers: bearer(token),
          remoteAddress: REMOTE,
        });
        expect(write.statusCode).toBe(403);
      },
    );

    it(
      'operator can mutate',
      async () => {
        const s = await setup(true);
        harness = s.harness;
        api = s.api;
        const token = await pairAccessClient(
          harness,
          'operator',
        );
        const response = await api.inject({
          method: 'POST',
          url: '/api/v1/managed-channels',
          payload: sample,
          headers: bearer(token),
          remoteAddress: REMOTE,
        });
        expect(response.statusCode).toBe(201);
      },
    );

    it(
      'operator cannot escalate via POST /commands (admin command → 403)',
      async () => {
        const s = await setup(true);
        harness = s.harness;
        api = s.api;
        const token = await pairAccessClient(
          harness,
          'operator',
        );
        const response = await api.inject({
          method: 'POST',
          url: '/api/v1/commands',
          payload: { 'auth:approve': { id: randomUUID() } },
          headers: bearer(token),
          remoteAddress: REMOTE,
        });
        expect(response.statusCode).toBe(403);
      },
    );

    it(
      'admin-only client routes: operator forbidden, admin allowed',
      async () => {
        const s = await setup(true);
        harness = s.harness;
        api = s.api;
        const operator = await pairAccessClient(
          harness,
          'operator',
        );
        const admin = await pairAccessClient(
          harness,
          'admin',
        );
        const forbidden = await api.inject({
          method: 'GET',
          url: '/api/v1/auth/access',
          headers: bearer(operator),
          remoteAddress: REMOTE,
        });
        expect(forbidden.statusCode).toBe(403);
        const allowed = await api.inject({
          method: 'GET',
          url: '/api/v1/auth/access',
          headers: bearer(admin),
          remoteAddress: REMOTE,
        });
        expect(allowed.statusCode).toBe(200);
      },
    );

    it(
      'operator is forbidden on the approve route (role derived from auth:approve command)',
      async () => {
        const s = await setup(true);
        harness = s.harness;
        api = s.api;
        const operator = await pairAccessClient(
          harness,
          'operator',
        );
        const secret = randomBytes(16).toString('base64url');
        const requested = await api.inject({
          method: 'POST',
          url: '/api/v1/auth/access/request',
          payload: {
            name: 'pending',
            tokenHash: createHash('sha256').update(secret)
              .digest('hex'),
          },
          remoteAddress: REMOTE,
        });
        const { id } = requested.json() as { id: string };
        const response = await api.inject({
          method: 'POST',
          url: `/api/v1/auth/access/${id}/approve`,
          payload: {},
          headers: bearer(operator),
          remoteAddress: REMOTE,
        });
        expect(response.statusCode).toBe(403);
      },
    );

    it(
      'an access client that does not exist is a 404 that names it',
      async () => {
        const s = await setup(true);
        harness = s.harness;
        api = s.api;
        const id = randomUUID();
        const response = await api.inject({
          method: 'GET',
          url: `/api/v1/auth/access/${id}`,
          remoteAddress: '127.0.0.1',
        });
        expect(response.statusCode).toBe(404);
        expect(response.json()).toEqual({
          error: {
            name: 'AccessClientNotFoundError',
            code: 'access_client_not_found',
            message: `Access client '${id}' not found`,
            statusCode: 404,
          },
        });
      },
    );

    it(
      'pairing request is public (no credentials, remote address)',
      async () => {
        const s = await setup(true);
        harness = s.harness;
        api = s.api;
        const response = await api.inject({
          method: 'POST',
          url: '/api/v1/auth/access/request',
          payload: {
            name: 'laptop',
            requestedRole: 'operator',
            tokenHash: createHash('sha256').update('whatever')
              .digest('hex'),
          },
          remoteAddress: REMOTE,
        });
        expect(response.statusCode).toBe(201);
        const body = response.json() as { id: string;
          status: string; };
        expect(body.status).toBe('pending');
        expect(body.id).toBeTruthy();
      },
    );

    it(
      'full REST pairing flow: request → approve route → authenticate with the token',
      async () => {
        const s = await setup(true);
        harness = s.harness;
        api = s.api;
        const secret = randomBytes(24).toString('base64url');

        const requested = await api.inject({
          method: 'POST',
          url: '/api/v1/auth/access/request',
          payload: {
            name: 'kiosk',
            requestedRole: 'viewer',
            tokenHash: createHash('sha256').update(secret)
              .digest('hex'),
          },
          remoteAddress: REMOTE,
        });
        expect(requested.statusCode).toBe(201);
        const { id } = requested.json() as { id: string };

        const approved = await api.inject({
          method: 'POST',
          url: `/api/v1/auth/access/${id}/approve`,
          payload: { role: 'operator' },
          remoteAddress: '127.0.0.1',
        });
        expect(approved.statusCode).toBe(200);
        const body = approved.json() as { role: string;
          status: string;
          tokenHash?: string; };
        expect(body.status).toBe('approved');
        expect(body.role).toBe('operator');
        expect(body.tokenHash).toBeUndefined();

        const write = await api.inject({
          method: 'POST',
          url: '/api/v1/managed-channels',
          payload: sample,
          headers: bearer(secret),
          remoteAddress: REMOTE,
        });
        expect(write.statusCode).toBe(201);
      },
    );

    it(
      'genuine loopback is auto-admin (bootstrap)',
      async () => {
        const s = await setup(true);
        harness = s.harness;
        api = s.api;
        const response = await api.inject({
          method: 'POST',
          url: '/api/v1/managed-channels',
          payload: sample,
          remoteAddress: '127.0.0.1',
        });
        expect(response.statusCode).toBe(201);
      },
    );

    it(
      'loopback with a forwarding header is NOT auto-admin → 401',
      async () => {
        const s = await setup(true);
        harness = s.harness;
        api = s.api;
        const response = await api.inject({
          method: 'POST',
          url: '/api/v1/managed-channels',
          payload: sample,
          remoteAddress: '127.0.0.1',
          headers: { 'x-forwarded-for': REMOTE },
        });
        expect(response.statusCode).toBe(401);
      },
    );

    it(
      'trustProxy: a pinned proxy\'s X-Forwarded-For resolves the real client',
      async () => {
        const s = await setupTrustProxy(['127.0.0.1/32']);
        harness = s.harness;
        api = s.api;
        const granted = await api.inject({
          method: 'GET',
          url: '/api/v1/auth/access',
          remoteAddress: '127.0.0.1',
          headers: { 'x-forwarded-for': '10.9.9.9' },
        });
        expect(granted.statusCode).toBe(200);
        const denied = await api.inject({
          method: 'GET',
          url: '/api/v1/auth/access',
          remoteAddress: '127.0.0.1',
          headers: { 'x-forwarded-for': '1.2.3.4' },
        });
        expect(denied.statusCode).toBe(401);
      },
    );

    it(
      'without trustProxy, X-Forwarded-For is ignored (the guard holds)',
      async () => {
        const s = await setupTrustProxy([]);
        harness = s.harness;
        api = s.api;
        const res = await api.inject({
          method: 'GET',
          url: '/api/v1/auth/access',
          remoteAddress: '127.0.0.1',
          headers: { 'x-forwarded-for': '10.9.9.9' },
        });
        expect(res.statusCode).toBe(401);
      },
    );

    describe(
      'GET /api/v1 tells the caller its own access',
      () => {
        const accessOf = async (
          authEnabled: boolean,
          request: (s: Awaited<ReturnType<typeof setup>>) => Promise<Record<string, unknown>>,
        ) => {
          const s = await setup(authEnabled);
          harness = s.harness;
          api = s.api;
          const response = await api.inject({
            method: 'GET',
            url: '/api/v1',
            ...await request(s),
          });
          expect(response.statusCode).toBe(200);
          return (response.json() as { access: unknown }).access;
        };

        it(
          'open when authentication is off',
          async () => {
            expect(await accessOf(
              false,
              async () => ({ remoteAddress: REMOTE }),
            )).toEqual({ via: 'open' });
          },
        );

        it(
          'the role a trusted network grants',
          async () => {
            expect(await accessOf(
              true,
              async () => ({}),
            )).toEqual({
              via: 'network',
              role: 'admin',
            });
          },
        );

        it(
          'the role and the name of the access client behind a token',
          async () => {
            expect(await accessOf(
              true,
              async (s) => ({
                remoteAddress: REMOTE,
                headers: bearer(await pairAccessClient(
                  s.harness,
                  'operator',
                )),
              }),
            )).toEqual({
              via: 'token',
              role: 'operator',
              client: 'operator-client',
            });
          },
        );
      },
    );
  },
);
