import type { NetworkInterfaceInfo } from 'node:os';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  checkConnectivity,
  hasNetworkAddress,
} from './check';
import { ping } from './ping';

vi.mock(
  './ping',
  () => ({ ping: vi.fn() }),
);

const address = (value: string): NetworkInterfaceInfo => ({
  address: value,
  netmask: '255.255.255.0',
  family: 'IPv4',
  mac: '00:00:00:00:00:00',
  internal: value === '127.0.0.1',
  cidr: `${value}/24`,
});

const address6 = (value: string): NetworkInterfaceInfo => ({
  address: value,
  netmask: 'ffff:ffff:ffff:ffff::',
  family: 'IPv6',
  mac: '00:00:00:00:00:00',
  internal: value === '::1',
  cidr: `${value}/64`,
  scopeid: 0,
});

const LOOPBACK_ONLY = { lo: [address('127.0.0.1')] };
const WITH_ADDRESS = {
  lo: [address('127.0.0.1')],
  eth0: [address('192.168.1.20')],
};

describe(
  'connectivity check',
  () => {
    const pinged = vi.mocked(ping);
    const never = new AbortController().signal;

    const answersFrom = (...hosts: string[]): void => {
      pinged.mockImplementation((host) => Promise.resolve(hosts.includes(host)));
    };

    beforeEach(() => {
      pinged.mockReset();
    });

    it(
      'is online when one of the targets answers',
      async () => {
        answersFrom('8.8.8.8');
        expect(await checkConnectivity(
          [
            '1.1.1.1',
            '8.8.8.8',
          ],
          never,
          LOOPBACK_ONLY,
        )).toBe('online');
        expect(pinged.mock.calls.map(([host]) => host)).toEqual([
          '1.1.1.1',
          '8.8.8.8',
        ]);
      },
    );

    it(
      'is online as soon as one target answers, and ends the pings still waiting',
      async () => {
        let waiting: AbortSignal | undefined;
        pinged.mockImplementation((
          host,
          signal,
        ) => {
          if (host === '8.8.8.8') {
            return Promise.resolve(true);
          }
          waiting = signal;
          return new Promise((resolve) => {
            signal.addEventListener(
              'abort',
              () => resolve(false),
            );
          });
        });
        expect(await checkConnectivity(
          [
            '1.1.1.1',
            '8.8.8.8',
          ],
          never,
        )).toBe('online');
        expect(waiting?.aborted).toBe(true);
      },
    );

    it(
      'has no internet when no target answers and the host has an address',
      async () => {
        answersFrom();
        expect(await checkConnectivity(
          [
            '1.1.1.1',
            '8.8.8.8',
          ],
          never,
          WITH_ADDRESS,
        )).toBe('no-internet');
      },
    );

    it(
      'has no network when no target answers and the host has only its loopback address',
      async () => {
        answersFrom();
        expect(await checkConnectivity(
          ['1.1.1.1'],
          never,
          LOOPBACK_ONLY,
        )).toBe('no-network');
      },
    );

    it(
      'rejects when ping could not be started',
      async () => {
        pinged.mockRejectedValue(new Error('spawn ping ENOENT'));
        await expect(checkConnectivity(
          [
            '1.1.1.1',
            '8.8.8.8',
          ],
          never,
          WITH_ADDRESS,
        )).rejects.toThrow('spawn ping ENOENT');
      },
    );

    it(
      'counts an address as a network when it is neither the loopback nor a link-local one',
      () => {
        expect(hasNetworkAddress(WITH_ADDRESS)).toBe(true);
        expect(hasNetworkAddress({ eth0: [address6('2001:db8::20')] })).toBe(true);
        expect(hasNetworkAddress(LOOPBACK_ONLY)).toBe(false);
        expect(hasNetworkAddress({
          lo: [
            address('127.0.0.1'),
            address6('::1'),
          ],
          eth0: [
            address('169.254.12.7'),
            address6('fe80::d81f:b6ff:fea8:fff3'),
          ],
        })).toBe(false);
        expect(hasNetworkAddress({})).toBe(false);
      },
    );
  },
);
