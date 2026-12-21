import type { HttpRequest } from '@/core/http';
import type { AuthnRequest } from './Authenticator';

/**
 * Shared adapter for all HTTP transports — the forwarded-header guard lives here.
 * Any `X-Forwarded-*`/`X-Real-IP`/`Forwarded` header → omit `trustedSourceAddress`
 * (peer is a proxy, not the client). `trustProxy=true` bypasses the guard when
 * Fastify's trustProxy has already resolved `request.ip` to the real client.
 */
export function httpAuthnRequest(
  request: HttpRequest,
  trustProxy = false,
): AuthnRequest {
  return makeAuthnRequest(
    parseBearer(request.headers.authorization),
    peerAddress(
      request,
      trustProxy,
    ),
  );
}

/**
 * Like `httpAuthnRequest` but also reads `?token=` for clients that can't set
 * headers (browser WebSocket). Header takes precedence. Query token is kept
 * separate — it lands in proxy logs, so HTTP transports stay header-only.
 */
export function wsAuthnRequest(
  request: HttpRequest,
  trustProxy = false,
): AuthnRequest {
  const token = parseBearer(request.headers.authorization) ?? queryToken(request);
  return makeAuthnRequest(
    token,
    peerAddress(
      request,
      trustProxy,
    ),
  );
}

function peerAddress(
  request: HttpRequest,
  trustProxy: boolean,
): string | undefined {
  if (trustProxy) {
    return request.ip;
  }
  return hasForwardingEvidence(request.headers) ? undefined : request.ip;
}

// Spread conditionals: exactOptionalPropertyTypes distinguishes missing optional from explicit undefined.
function makeAuthnRequest(
  token: string | undefined,
  trustedSourceAddress: string | undefined,
): AuthnRequest {
  return {
    ...(token !== undefined ? { token } : {}),
    ...(trustedSourceAddress !== undefined ? { trustedSourceAddress } : {}),
  };
}

function queryToken(request: HttpRequest): string | undefined {
  const query = request.query as Record<string, unknown> | undefined;
  const token = query?.['token'];
  return typeof token === 'string' ? token : undefined;
}

function hasForwardingEvidence(headers: HttpRequest['headers']): boolean {
  for (const header of Object.keys(headers)) {
    const lower = header.toLowerCase();
    if (
      lower.startsWith('x-forwarded-')
      || lower === 'x-real-ip'
      || lower === 'forwarded'
    ) {
      return true;
    }
  }
  return false;
}

function parseBearer(authorization: string | undefined): string | undefined {
  if (authorization === undefined) {
    return undefined;
  }
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  return match ? match[1]!.trim() : undefined;
}
