import {
  createHash,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import type { Role } from '@/core/auth';
import type { TestHarness } from '@/core/testing';

/** Requests and approves an access client with `role`; returns its bearer secret. */
export async function pairAccessClient(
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
