import { createHash } from 'node:crypto';
import { ROLE_RANK } from '@/core/auth';
import type {
  AuthResult,
  Principal,
  Role,
} from '@/core/auth';
import type { AuthnRequest } from '@/core/authn';
import type { Store } from '@/core/storage';
import type { TrustMatcher } from './trustedNetworks';
import type { AuthState } from './types';

export type AuthRuntime = {
  matchTrustedRole: TrustMatcher;
  store: Store;
};

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

export function resolvePrincipal(
  request: AuthnRequest,
  runtime: AuthRuntime,
): AuthResult {
  // Token evaluated first so it wins an exact-rank tie (carries a specific identity).
  const candidates: Principal[] = [];

  if (request.token !== undefined) {
    const client = resolveToken(
      request.token,
      runtime.store,
    );
    if (client !== undefined) {
      candidates.push({
        role: client.role,
        clientId: client.id,
        via: 'token',
        name: client.name,
      });
    }
  }
  if (request.trustedSourceAddress !== undefined) {
    const role = runtime.matchTrustedRole(request.trustedSourceAddress);
    if (role !== undefined) {
      candidates.push({
        role,
        clientId: request.trustedSourceAddress,
        via: 'network',
      });
    }
  }

  if (candidates.length === 0) {
    return { kind: 'anonymous' };
  }
  const best = candidates.reduce((
    a,
    b,
  ) => (ROLE_RANK[b.role] > ROLE_RANK[a.role] ? b : a));
  return {
    kind: 'principal',
    ...best,
  };
}

function resolveToken(
  token: string,
  store: Store,
): { role: Role;
  id: string;
  name: string; } | undefined {
  const hash = sha256Hex(token);
  const access = store.slice<AuthState>('access').get();
  for (const client of Object.values(access)) {
    if (
      client.status === 'approved'
      && client.role !== undefined
      && client.tokenHash === hash
    ) {
      return {
        role: client.role,
        id: client.id,
        name: client.name,
      };
    }
  }
  return undefined;
}
