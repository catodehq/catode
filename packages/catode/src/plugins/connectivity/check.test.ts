import { createServer } from 'node:net';
import type {
  AddressInfo,
  Server,
} from 'node:net';
import type { NetworkInterfaceInfo } from 'node:os';
import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';
import {
  canConnect,
  checkConnectivity,
  hasNetworkAddress,
} from './check';
import type { ConnectivityTarget } from './configSchema';

const TIMEOUT_MS = 2_000;

const address = (internal: boolean): NetworkInterfaceInfo => ({
  address: internal ? '127.0.0.1' : '192.168.1.20',
  netmask: internal ? '255.0.0.0' : '255.255.255.0',
  family: 'IPv4',
  mac: '00:00:00:00:00:00',
  internal,
  cidr: internal ? '127.0.0.1/8' : '192.168.1.20/24',
});

const LOOPBACK_ONLY = { lo: [address(true)] };
const WITH_ADDRESS = {
  lo: [address(true)],
  eth0: [address(false)],
};

describe(
  'connectivity check',
  () => {
    const servers: Server[] = [];

    const listen = async (): Promise<ConnectivityTarget> => {
      const server = createServer((socket) => socket.destroy());
      servers.push(server);
      await new Promise<void>((resolve) => {
        server.listen(
          0,
          '127.0.0.1',
          resolve,
        );
      });
      return {
        host: '127.0.0.1',
        port: (server.address() as AddressInfo).port,
      };
    };

    const closedPort = async (): Promise<ConnectivityTarget> => {
      const target = await listen();
      const server = servers.pop()!;
      await new Promise((resolve) => {
        server.close(resolve);
      });
      return target;
    };

    afterEach(async () => {
      await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => {
        server.close(resolve);
      })));
    });

    it(
      'connects to a port that accepts the connection',
      async () => {
        const target = await listen();
        expect(await canConnect(
          target,
          TIMEOUT_MS,
          new AbortController().signal,
        )).toBe(true);
      },
    );

    it(
      'does not connect to a port nothing listens on',
      async () => {
        const target = await closedPort();
        expect(await canConnect(
          target,
          TIMEOUT_MS,
          new AbortController().signal,
        )).toBe(false);
      },
    );

    it(
      'does not connect once it was told to stop',
      async () => {
        const target = await listen();
        const stop = new AbortController();
        stop.abort();
        expect(await canConnect(
          target,
          TIMEOUT_MS,
          stop.signal,
        )).toBe(false);
      },
    );

    it(
      'is online when one of the targets accepts the connection',
      async () => {
        const targets = [
          await closedPort(),
          await listen(),
        ];
        expect(await checkConnectivity(
          targets,
          TIMEOUT_MS,
          new AbortController().signal,
          LOOPBACK_ONLY,
        )).toBe('online');
      },
    );

    it(
      'has no internet when no target answers and the host has an address',
      async () => {
        expect(await checkConnectivity(
          [await closedPort()],
          TIMEOUT_MS,
          new AbortController().signal,
          WITH_ADDRESS,
        )).toBe('no-internet');
      },
    );

    it(
      'has no network when no target answers and the host has only its loopback address',
      async () => {
        expect(await checkConnectivity(
          [await closedPort()],
          TIMEOUT_MS,
          new AbortController().signal,
          LOOPBACK_ONLY,
        )).toBe('no-network');
      },
    );

    it(
      'counts an address as a network only when it is not internal',
      () => {
        expect(hasNetworkAddress(WITH_ADDRESS)).toBe(true);
        expect(hasNetworkAddress(LOOPBACK_ONLY)).toBe(false);
        expect(hasNetworkAddress({})).toBe(false);
      },
    );
  },
);
