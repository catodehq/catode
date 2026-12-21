import {
  describe,
  expect,
  it,
} from 'vitest';
import type { HttpRequest } from '@/core/http';
import {
  httpAuthnRequest,
  wsAuthnRequest,
} from './http';

function request(
  ip: string,
  headers: Record<string, string> = {},
  query: Record<string, unknown> = {},
): HttpRequest {
  return {
    ip,
    headers,
    query,
  } as unknown as HttpRequest;
}

describe(
  'httpAuthnRequest',
  () => {
    it(
      'extracts a bearer token',
      () => {
        expect(httpAuthnRequest(request(
          '203.0.113.5',
          { authorization: 'Bearer abc123' },
        )).token).toBe('abc123');
      },
    );

    it(
      'no Authorization header → no token',
      () => {
        expect(httpAuthnRequest(request('203.0.113.5')).token).toBeUndefined();
      },
    );

    it(
      'a direct connection → trustedSourceAddress is the peer ip (trust decided downstream)',
      () => {
        expect(httpAuthnRequest(request('127.0.0.1')).trustedSourceAddress).toBe('127.0.0.1');
        expect(httpAuthnRequest(request('::1')).trustedSourceAddress).toBe('::1');
        expect(httpAuthnRequest(request('203.0.113.5')).trustedSourceAddress).toBe('203.0.113.5');
      },
    );

    it(
      'a forwarding header → no trustedSourceAddress (peer is a proxy, not the client)',
      () => {
        expect(httpAuthnRequest(request(
          '127.0.0.1',
          { 'x-forwarded-for': '198.51.100.7' },
        )).trustedSourceAddress).toBeUndefined();
        expect(httpAuthnRequest(request(
          '127.0.0.1',
          { forwarded: 'for=1.2.3.4' },
        )).trustedSourceAddress).toBeUndefined();
        expect(httpAuthnRequest(request(
          '127.0.0.1',
          { 'x-real-ip': '1.2.3.4' },
        )).trustedSourceAddress).toBeUndefined();
      },
    );

    it(
      'ignores a ?token= query param (header-only channel)',
      () => {
        expect(httpAuthnRequest(request(
          '203.0.113.5',
          {},
          { token: 'fromquery' },
        )).token).toBeUndefined();
      },
    );
  },
);

describe(
  'wsAuthnRequest',
  () => {
    it(
      'extracts the token from a ?token= query param',
      () => {
        expect(wsAuthnRequest(request(
          '203.0.113.5',
          {},
          { token: 'qtok' },
        )).token).toBe('qtok');
      },
    );

    it(
      'a Bearer header still wins over the query param',
      () => {
        expect(wsAuthnRequest(request(
          '203.0.113.5',
          { authorization: 'Bearer htok' },
          { token: 'qtok' },
        )).token).toBe('htok');
      },
    );

    it(
      'no header and no query token → no token',
      () => {
        expect(wsAuthnRequest(request('203.0.113.5')).token).toBeUndefined();
      },
    );

    it(
      'the forwarded guard is identical — a query token does not bypass it',
      () => {
        expect(wsAuthnRequest(request('127.0.0.1')).trustedSourceAddress).toBe('127.0.0.1');
        expect(wsAuthnRequest(request(
          '127.0.0.1',
          { 'x-forwarded-for': '198.51.100.7' },
          { token: 'qtok' },
        )).trustedSourceAddress).toBeUndefined();
      },
    );
  },
);

describe(
  'trustProxy flag',
  () => {
    it(
      'trustProxy=true → trust request.ip directly, even with a forwarding header',
      () => {
        expect(httpAuthnRequest(
          request(
            '203.0.113.9',
            { 'x-forwarded-for': '203.0.113.9' },
          ),
          true,
        ).trustedSourceAddress).toBe('203.0.113.9');
        expect(wsAuthnRequest(
          request(
            '203.0.113.9',
            { 'x-forwarded-for': '203.0.113.9' },
          ),
          true,
        ).trustedSourceAddress).toBe('203.0.113.9');
      },
    );

    it(
      'trustProxy=false (default) → a forwarding header still suppresses the address',
      () => {
        expect(httpAuthnRequest(request(
          '127.0.0.1',
          { 'x-forwarded-for': '203.0.113.9' },
        )).trustedSourceAddress).toBeUndefined();
      },
    );
  },
);
