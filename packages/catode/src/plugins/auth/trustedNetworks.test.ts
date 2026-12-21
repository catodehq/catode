import {
  describe,
  expect,
  it,
} from 'vitest';
import { isAppError } from '@/lib/errors';
import { buildTrustMatcher } from './trustedNetworks';

describe(
  'buildTrustMatcher',
  () => {
    it(
      'maps loopback to admin by default-style config; non-loopback → undefined',
      () => {
        const match = buildTrustMatcher({
          admin: [
            '127.0.0.1/32',
            '::1/128',
          ],
          operator: [],
          viewer: [],
        });
        expect(match('127.0.0.1')).toBe('admin');
        expect(match('::1')).toBe('admin');
        expect(match('203.0.113.5')).toBeUndefined();
      },
    );

    it(
      'matches a CIDR subnet (the Docker-network case)',
      () => {
        const match = buildTrustMatcher({
          admin: ['127.0.0.1/32'],
          operator: ['172.18.0.0/16'],
          viewer: [],
        });
        expect(match('172.18.0.5')).toBe('operator');
        expect(match('172.18.255.254')).toBe('operator');
        expect(match('172.19.0.1')).toBeUndefined();
      },
    );

    it(
      'most-privileged matching network wins',
      () => {
        const match = buildTrustMatcher({
          admin: ['10.0.0.0/8'],
          operator: ['10.0.0.0/24'],
          viewer: [],
        });
        expect(match('10.0.0.5')).toBe('admin');
      },
    );

    it(
      'an IPv4-mapped IPv6 peer collapses to its IPv4 form and matches an IPv4 CIDR',
      () => {
        const match = buildTrustMatcher({
          admin: ['127.0.0.1/32'],
          operator: [],
          viewer: [],
        });
        expect(match('::ffff:127.0.0.1')).toBe('admin');
      },
    );

    it(
      'an unparseable address grants nothing',
      () => {
        const match = buildTrustMatcher({
          admin: ['127.0.0.1/32'],
          operator: [],
          viewer: [],
        });
        expect(match('not-an-ip')).toBeUndefined();
      },
    );

    it(
      'an invalid CIDR throws TrustedNetworkCidrInvalidError at build time',
      () => {
        let caught: unknown;
        try {
          buildTrustMatcher({
            admin: ['not-a-cidr'],
            operator: [],
            viewer: [],
          });
        } catch (error) {
          caught = error;
        }
        expect(isAppError(caught) && caught.name).toBe('TrustedNetworkCidrInvalidError');
      },
    );
  },
);
