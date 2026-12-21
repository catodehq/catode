import {
  describe,
  expect,
  it,
} from 'vitest';
import { isAppError } from '@/lib/errors';
import type { Config } from './Config';
import { assertTrustProxyDisjoint } from './trustProxyGuard';

function stubConfig(slices: Record<string, unknown>): Config {
  return {
    pluginNames: () => Object.keys(slices),
    getPluginValue: (name: string) => slices[name],
  } as unknown as Config;
}

describe(
  'assertTrustProxyDisjoint',
  () => {
    it(
      'throws when a broad trustProxy range contains a trustedNetworks client (the exploit)',
      () => {
        let caught: unknown;
        try {
          assertTrustProxyDisjoint(stubConfig({
            auth: { trustedNetworks: { admin: ['10.0.0.5/32'] } },
            'rest-api': { trustProxy: ['10.0.0.0/8'] },
          }));
        } catch (error) {
          caught = error;
        }
        expect(isAppError(caught) && caught.name).toBe('TrustProxyOverlapsTrustedNetworkError');
      },
    );

    it(
      'throws on an exact range match',
      () => {
        expect(() => assertTrustProxyDisjoint(stubConfig({
          auth: { trustedNetworks: { operator: ['172.18.0.0/16'] } },
          'renderer-bridge': { trustProxy: ['172.18.0.0/16'] },
        }))).toThrow(/overlaps/);
      },
    );

    it(
      'passes when proxy hops are disjoint from client ranges',
      () => {
        expect(() => assertTrustProxyDisjoint(stubConfig({
          auth: { trustedNetworks: { admin: ['10.0.0.5/32'] } },
          'rest-api': { trustProxy: ['10.0.0.1/32'] },
        }))).not.toThrow();
      },
    );

    it(
      'passes when there is no trustedNetworks, no trustProxy, or no auth slice',
      () => {
        expect(() => assertTrustProxyDisjoint(stubConfig({
          auth: { trustedNetworks: { admin: [] } },
          'rest-api': { trustProxy: ['10.0.0.0/8'] },
        }))).not.toThrow();
        expect(() => assertTrustProxyDisjoint(stubConfig({
          auth: { trustedNetworks: { admin: ['10.0.0.0/8'] } },
          'rest-api': { trustProxy: [] },
        }))).not.toThrow();
        expect(() => assertTrustProxyDisjoint(stubConfig({
          'rest-api': { trustProxy: ['10.0.0.0/8'] },
        }))).not.toThrow();
      },
    );

    it(
      'does not flag a v4 proxy against a v6 client range (cross-family)',
      () => {
        expect(() => assertTrustProxyDisjoint(stubConfig({
          auth: { trustedNetworks: { admin: ['::1/128'] } },
          'rest-api': { trustProxy: ['10.0.0.0/8'] },
        }))).not.toThrow();
      },
    );
  },
);
