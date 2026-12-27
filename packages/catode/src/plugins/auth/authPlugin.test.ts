import { randomUUID } from 'node:crypto';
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
import { sha256Hex } from './authenticator';
import type {
  AuthState,
  AccessClient,
} from './types';

describe(
  'auth plugin commands',
  () => {
    let harness: TestHarness;

    const tokenHash = sha256Hex('a-secret');

    const access = (): AuthState => harness.store.slice<AuthState>('access').get() as AuthState;
    const client = (id: string): AccessClient | undefined => access()[id];

    const request = async (
      id: string,
      requestedRole: AccessClient['requestedRole'] = 'viewer',
    ): Promise<void> => {
      await harness.commands.execute({
        'auth:request': {
          id,
          name: 'client',
          requestedRole,
          tokenHash,
        },
      });
    };

    beforeEach(async () => {
      harness = await createTestHarness({
        prefix: 'catode-auth-cmd-',
        plugins: [authPlugin],
      });
      await authPlugin.onRegister?.(harness.pluginContextFor('auth'));
    });

    afterEach(async () => {
      await harness.cleanup();
    });

    it(
      'auth:request creates a pending client carrying the requested role',
      async () => {
        const id = randomUUID();
        await request(
          id,
          'operator',
        );
        expect(client(id)).toMatchObject({
          id,
          status: 'pending',
          requestedRole: 'operator',
          tokenHash,
        });
        expect(client(id)?.role).toBeUndefined();
      },
    );

    it(
      'auth:approve without an override grants the requested role',
      async () => {
        const id = randomUUID();
        await request(
          id,
          'operator',
        );
        await harness.commands.execute({ 'auth:approve': { id } });
        expect(client(id)).toMatchObject({
          status: 'approved',
          role: 'operator',
        });
        expect(client(id)?.approvedAt).toBeTruthy();
      },
    );

    it(
      'auth:approve overrides the requested role when given one',
      async () => {
        const id = randomUUID();
        await request(
          id,
          'admin',
        );
        await harness.commands.execute({
          'auth:approve': {
            id,
            role: 'viewer',
          },
        });
        expect(client(id)?.role).toBe('viewer');
      },
    );

    it(
      'auth:reject deletes the pending request',
      async () => {
        const id = randomUUID();
        await request(id);
        await harness.commands.execute({ 'auth:reject': { id } });
        expect(client(id)).toBeUndefined();
      },
    );

    it(
      'auth:revoke marks an approved client revoked (kept for audit)',
      async () => {
        const id = randomUUID();
        await request(id);
        await harness.commands.execute({ 'auth:approve': { id } });
        await harness.commands.execute({ 'auth:revoke': { id } });
        expect(client(id)?.status).toBe('revoked');
        expect(client(id)?.revokedAt).toBeTruthy();
      },
    );

    it(
      'auth:revoke on a revoked client keeps the time of the first revocation',
      async () => {
        const id = randomUUID();
        await request(id);
        await harness.commands.execute({ 'auth:approve': { id } });
        await harness.commands.execute({ 'auth:revoke': { id } });
        const revoked = client(id);
        await harness.commands.execute({ 'auth:revoke': { id } });
        expect(client(id)).toBe(revoked);
      },
    );

    it(
      'auth:approve on a revoked client removes revokedAt',
      async () => {
        const id = randomUUID();
        await request(id);
        await harness.commands.execute({ 'auth:approve': { id } });
        await harness.commands.execute({ 'auth:revoke': { id } });
        await harness.commands.execute({ 'auth:approve': { id } });
        expect(client(id)?.status).toBe('approved');
        expect(client(id)?.revokedAt).toBeUndefined();
      },
    );

    it(
      'auth:approve on an unknown id throws AccessClientNotFoundError',
      async () => {
        await expect(harness.commands.execute({ 'auth:approve': { id: randomUUID() } })).rejects.toThrow(/AccessClientNotFound|not found/);
      },
    );
  },
);
