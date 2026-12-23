import { randomUUID } from 'node:crypto';
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from 'vitest';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { plugin as authPlugin } from '@/plugins/auth';
import {
  resolvePrincipal,
  sha256Hex,
} from './authenticator';
import type { AuthRuntime } from './authenticator';
import { buildTrustMatcher } from './trustedNetworks';

const adminLoopback = buildTrustMatcher({
  admin: [
    '127.0.0.1/32',
    '::1/128',
  ],
  operator: [],
  viewer: [],
});
const operatorLoopback = buildTrustMatcher({
  admin: [],
  operator: [
    '127.0.0.1/32',
    '::1/128',
  ],
  viewer: [],
});
const noTrust = buildTrustMatcher({
  admin: [],
  operator: [],
  viewer: [],
});

const GOOD_SECRET = 'good-secret-value'; // approved operator
const ADMIN_SECRET = 'admin-secret-value'; // approved admin
const REVOKED_SECRET = 'revoked-secret-value';

describe(
  'resolvePrincipal',
  () => {
    let harness: TestHarness;
    let store: TestHarness['store'];
    let adminId: string;

    beforeAll(async () => {
      harness = await createTestHarness({
        prefix: 'catode-auth-',
        plugins: [authPlugin],
      });
      await authPlugin.onRegister?.(harness.pluginContextFor('auth'));
      store = harness.store;

      const approvedId = randomUUID();
      await harness.commands.execute({
        'auth:request': {
          id: approvedId,
          name: 'approved',
          requestedRole: 'operator',
          tokenHash: sha256Hex(GOOD_SECRET),
        },
      });
      await harness.commands.execute({ 'auth:approve': { id: approvedId } });

      adminId = randomUUID();
      await harness.commands.execute({
        'auth:request': {
          id: adminId,
          name: 'admin-client',
          requestedRole: 'admin',
          tokenHash: sha256Hex(ADMIN_SECRET),
        },
      });
      await harness.commands.execute({ 'auth:approve': { id: adminId } });

      const revokedId = randomUUID();
      await harness.commands.execute({
        'auth:request': {
          id: revokedId,
          name: 'revoked',
          requestedRole: 'admin',
          tokenHash: sha256Hex(REVOKED_SECRET),
        },
      });
      await harness.commands.execute({ 'auth:approve': { id: revokedId } });
      await harness.commands.execute({ 'auth:revoke': { id: revokedId } });
    });

    afterAll(async () => {
      await harness.cleanup();
    });

    const runtime = (matchTrustedRole = adminLoopback): AuthRuntime => ({
      matchTrustedRole,
      store,
    });

    it(
      'grants the matched role on a trusted source address, attributed by address',
      () => {
        expect(resolvePrincipal(
          { trustedSourceAddress: '127.0.0.1' },
          runtime(),
        )).toEqual({
          kind: 'principal',
          role: 'admin',
          clientId: '127.0.0.1',
          via: 'network',
        });
      },
    );

    it(
      'a trusted address outside every configured range → anonymous',
      () => {
        // In-config matcher, but a non-loopback address matches no range.
        expect(resolvePrincipal(
          { trustedSourceAddress: '203.0.113.5' },
          runtime(),
        )).toEqual({ kind: 'anonymous' });
        expect(resolvePrincipal(
          { trustedSourceAddress: '127.0.0.1' },
          runtime(noTrust),
        )).toEqual({ kind: 'anonymous' });
      },
    );

    it(
      'a non-matching trusted address falls through to the token',
      () => {
        expect(resolvePrincipal(
          {
            trustedSourceAddress: '203.0.113.5',
            token: GOOD_SECRET,
          },
          runtime(),
        )).toMatchObject({
          kind: 'principal',
          role: 'operator',
        });
      },
    );

    it(
      'network grant higher than the token wins (admin network + operator token → admin)',
      () => {
        expect(resolvePrincipal(
          {
            trustedSourceAddress: '127.0.0.1',
            token: GOOD_SECRET,
          },
          runtime(),
        )).toEqual({
          kind: 'principal',
          role: 'admin',
          clientId: '127.0.0.1',
          via: 'network',
        });
      },
    );

    it(
      'token higher than the network grant wins (operator network + admin token → admin), no downgrade',
      () => {
        expect(resolvePrincipal(
          {
            trustedSourceAddress: '127.0.0.1',
            token: ADMIN_SECRET,
          },
          runtime(operatorLoopback),
        )).toEqual({
          kind: 'principal',
          role: 'admin',
          clientId: adminId,
          via: 'token',
          name: 'admin-client',
        });
      },
    );

    it(
      'an exact-rank tie is attributed to the token (its specific identity)',
      () => {
        expect(resolvePrincipal(
          {
            trustedSourceAddress: '127.0.0.1',
            token: GOOD_SECRET,
          },
          runtime(operatorLoopback),
        )).toMatchObject({
          kind: 'principal',
          role: 'operator',
          clientId: expect.not.stringMatching('127.0.0.1'),
        });
      },
    );

    it(
      'resolves a valid token to its granted role',
      () => {
        expect(resolvePrincipal(
          { token: GOOD_SECRET },
          runtime(),
        )).toMatchObject({
          kind: 'principal',
          role: 'operator',
        });
      },
    );

    it(
      'rejects an unknown token as anonymous',
      () => {
        expect(resolvePrincipal(
          { token: 'not-a-real-token' },
          runtime(),
        )).toEqual({ kind: 'anonymous' });
      },
    );

    it(
      'rejects a revoked client token as anonymous',
      () => {
        expect(resolvePrincipal(
          { token: REVOKED_SECRET },
          runtime(),
        )).toEqual({ kind: 'anonymous' });
      },
    );

    it(
      'no credentials and no trusted address → anonymous',
      () => {
        expect(resolvePrincipal(
          {},
          runtime(),
        )).toEqual({ kind: 'anonymous' });
      },
    );
  },
);
