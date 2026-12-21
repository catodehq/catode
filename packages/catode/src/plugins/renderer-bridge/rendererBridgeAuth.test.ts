import {
  createHash,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import {
  describe,
  expect,
  it,
} from 'vitest';
import type { HttpRequest } from '@/core/http';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { plugin as authPlugin } from '@/plugins/auth';
import { authorizeBridgeConnection } from './rendererBridgePlugin';

const REMOTE = '203.0.113.5';

type Role = 'viewer' | 'operator' | 'admin';

function upgrade(options: {
  ip: string;
  token?: string;
  headerToken?: string;
  forwarded?: boolean;
}): HttpRequest {
  return {
    ip: options.ip,
    headers: {
      ...(options.headerToken !== undefined
        ? { authorization: `Bearer ${options.headerToken}` }
        : {}),
      ...(options.forwarded === true ? { 'x-forwarded-for': '198.51.100.7' } : {}),
    },
    query: options.token !== undefined ? { token: options.token } : {},
  } as unknown as HttpRequest;
}

async function setup(authEnabled: boolean): Promise<TestHarness> {
  const harness = await createTestHarness({
    prefix: 'catode-bridge-auth-',
    plugins: [authPlugin],
    ...(authEnabled ? { configRaw: { auth: { enabled: true } } } : {}),
    deviceName: 'bridge-auth-host',
  });
  await authPlugin.onRegister?.(harness.pluginContextFor('auth'));
  return harness;
}

async function pair(
  harness: TestHarness,
  role: Role,
): Promise<string> {
  const secret = randomBytes(24).toString('base64url');
  const id = randomUUID();
  await harness.commands.execute({
    'auth:request': {
      id,
      name: `${role}-client`,
      requestedRole: role,
      tokenHash: createHash('sha256').update(secret)
        .digest('hex'),
    },
  });
  await harness.commands.execute({ 'auth:approve': { id } });
  return secret;
}

describe(
  'authorizeBridgeConnection',
  () => {
    it(
      'auth off → any connection is allowed (disabled → allowed)',
      async () => {
        const harness = await setup(false);
        const ctx = harness.pluginContextFor('renderer-bridge');
        expect(await authorizeBridgeConnection(
          ctx,
          upgrade({ ip: REMOTE }),
        )).toEqual({ allowed: true });
        await harness.cleanup();
      },
    );

    it(
      'auth on, loopback with no token → allowed (trusted-local admin)',
      async () => {
        const harness = await setup(true);
        const ctx = harness.pluginContextFor('renderer-bridge');
        expect(await authorizeBridgeConnection(
          ctx,
          upgrade({ ip: '127.0.0.1' }),
        )).toEqual({ allowed: true });
        await harness.cleanup();
      },
    );

    it(
      'auth on, remote with no token → denied as unauthenticated',
      async () => {
        const harness = await setup(true);
        const ctx = harness.pluginContextFor('renderer-bridge');
        expect(await authorizeBridgeConnection(
          ctx,
          upgrade({ ip: REMOTE }),
        )).toEqual({
          allowed: false,
          reason: 'unauthenticated',
        });
        await harness.cleanup();
      },
    );

    it(
      'auth on, loopback BUT forwarded → no longer trusted-local → denied',
      async () => {
        const harness = await setup(true);
        const ctx = harness.pluginContextFor('renderer-bridge');
        expect(await authorizeBridgeConnection(
          ctx,
          upgrade({
            ip: '127.0.0.1',
            forwarded: true,
          }),
        )).toEqual({
          allowed: false,
          reason: 'unauthenticated',
        });
        await harness.cleanup();
      },
    );

    it(
      'auth on, remote with a valid viewer token in the query param → allowed',
      async () => {
        const harness = await setup(true);
        const secret = await pair(
          harness,
          'viewer',
        );
        const ctx = harness.pluginContextFor('renderer-bridge');
        expect(await authorizeBridgeConnection(
          ctx,
          upgrade({
            ip: REMOTE,
            token: secret,
          }),
        )).toEqual({ allowed: true });
        await harness.cleanup();
      },
    );

    it(
      'auth on, remote with a valid token in a Bearer header → allowed',
      async () => {
        const harness = await setup(true);
        const secret = await pair(
          harness,
          'viewer',
        );
        const ctx = harness.pluginContextFor('renderer-bridge');
        expect(await authorizeBridgeConnection(
          ctx,
          upgrade({
            ip: REMOTE,
            headerToken: secret,
          }),
        )).toEqual({ allowed: true });
        await harness.cleanup();
      },
    );

    it(
      'auth on, remote with an unknown token → denied as unauthenticated',
      async () => {
        const harness = await setup(true);
        const ctx = harness.pluginContextFor('renderer-bridge');
        expect(await authorizeBridgeConnection(
          ctx,
          upgrade({
            ip: REMOTE,
            token: 'not-a-real-secret',
          }),
        )).toEqual({
          allowed: false,
          reason: 'unauthenticated',
        });
        await harness.cleanup();
      },
    );
  },
);
