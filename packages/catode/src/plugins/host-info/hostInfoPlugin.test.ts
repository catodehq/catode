import {
  mkdtemp,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createLogger } from '@/core/logger';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { isAppError } from '@/lib/errors';
import { hostInfoConfigSchema } from './configSchema';
import { parseCpuInfo } from './cpu';
import { hostInfoPlugin } from './hostInfoPlugin';
import {
  gatherNetworkInfo,
  parseDefaultRouteInterface,
  pickByNameHeuristic,
} from './network';
import type { NetworkInfo } from './network';
import {
  gatherHostInfo,
  refreshNetwork,
} from './runtime';
import type {
  HostInfoConfig,
  HostInfoState,
} from './types';

const DEFAULT_CONFIG: HostInfoConfig = hostInfoConfigSchema.parse({});

describe(
  'parseCpuInfo',
  () => {
    it(
      'splits on blank lines and normalizes keys to lowercase',
      () => {
        const input = [
          'processor\t: 0',
          'model name\t: ARMv7 Processor rev 4 (v7l)',
          'BogoMIPS\t: 38.40',
          'Hardware\t: BCM2835',
          'Model\t: Raspberry Pi 3 Model B Rev 1.2',
          '',
          'processor\t: 1',
          'model name\t: ARMv7 Processor rev 4 (v7l)',
          '',
        ].join('\n');
        const result = parseCpuInfo(input);
        expect(result).toHaveLength(2);
        expect(result[0]?.['model name']).toBe('ARMv7 Processor rev 4 (v7l)');
        expect(result[0]?.hardware).toBe('BCM2835');
        expect(result[0]?.model).toBe('Raspberry Pi 3 Model B Rev 1.2');
        expect(result[1]?.processor).toBe('1');
      },
    );

    it(
      'tolerates CRLF line endings and ignores malformed lines',
      () => {
        const input = 'processor\t: 0\r\nmodel name\t: x86_64\r\nGarbage Line\r\n\r\nprocessor\t: 1\r\n';
        const result = parseCpuInfo(input);
        expect(result[0]?.processor).toBe('0');
        expect(result[0]?.['model name']).toBe('x86_64');
        expect(result[0]?.['garbage line']).toBeUndefined();
      },
    );

    it(
      'returns a single empty record for empty input',
      () => {
        expect(parseCpuInfo('')).toEqual([{}]);
      },
    );
  },
);

describe(
  'parseDefaultRouteInterface',
  () => {
    const HEADER = 'Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\tMTU\tWindow\tIRTT';

    it(
      'returns the default-route interface (destination 00000000) ',
      () => {
        const input = [
          HEADER,
          'eth0\t00000000\t0102A8C0\t0003\t0\t0\t100\t00000000\t0\t0\t0',
          'eth0\t0002A8C0\t00000000\t0001\t0\t0\t0\t00FFFFFF\t0\t0\t0',
        ].join('\n');
        expect(parseDefaultRouteInterface(input)).toBe('eth0');
      },
    );

    it(
      'picks the lowest-metric default route when multiple are present',
      () => {
        const input = [
          HEADER,
          'wlan0\t00000000\t0102A8C0\t0003\t0\t0\t600\t00000000\t0\t0\t0',
          'eth0\t00000000\t0102A8C0\t0003\t0\t0\t100\t00000000\t0\t0\t0',
        ].join('\n');
        expect(parseDefaultRouteInterface(input)).toBe('eth0');
      },
    );

    it(
      'returns null when there is no default route',
      () => {
        const input = [
          HEADER,
          'eth0\t0002A8C0\t00000000\t0001\t0\t0\t0\t00FFFFFF\t0\t0\t0',
        ].join('\n');
        expect(parseDefaultRouteInterface(input)).toBeNull();
      },
    );

    it(
      'returns null for empty input',
      () => {
        expect(parseDefaultRouteInterface('')).toBeNull();
      },
    );
  },
);

describe(
  'pickByNameHeuristic',
  () => {
    it(
      'prefers wired over wireless',
      () => {
        expect(pickByNameHeuristic([
          'wlan0',
          'eth0',
        ])).toBe('eth0');
      },
    );

    it(
      'prefers wired/wireless over virtual',
      () => {
        expect(pickByNameHeuristic([
          'docker0',
          'wlan0',
        ])).toBe('wlan0');
        expect(pickByNameHeuristic([
          'tun0',
          'eth0',
        ])).toBe('eth0');
      },
    );

    it(
      'picks alphabetically within a tier',
      () => {
        expect(pickByNameHeuristic([
          'eth1',
          'eth0',
        ])).toBe('eth0');
      },
    );

    it(
      'falls through to unknown names when no recognised prefix matches',
      () => {
        expect(pickByNameHeuristic(['someweird0'])).toBe('someweird0');
      },
    );

    it(
      'returns null for an empty candidate list',
      () => {
        expect(pickByNameHeuristic([])).toBeNull();
      },
    );
  },
);

describe(
  'gatherHostInfo',
  () => {
    it(
      'returns the full shape with cpu base fields and network section populated',
      async () => {
        const harness = await createTestHarness({
          prefix: 'catode-hostinfo-',
          deviceName: 'gather-test-box',
        });
        try {
          const info = await gatherHostInfo(
            DEFAULT_CONFIG,
            harness.managerContext.deviceName,
            harness.logger,
          );
          expect(info.name).toBe('gather-test-box');
          expect(info.hostname).toBeTruthy();
          expect(info.cpu?.arch).toBeTruthy();
          expect(info.cpu?.cores).toBeGreaterThan(0);
          expect(info.network).toHaveProperty('interfaces');
          expect(info.network).toHaveProperty('primary');
          expect(Array.isArray(info.network.interfaces)).toBe(true);
        } finally {
          await harness.cleanup();
        }
      },
    );
  },
);

describe(
  'hostInfoPlugin',
  () => {
    let harness: TestHarness | undefined;

    beforeEach(() => {
      harness = undefined;
    });

    afterEach(async () => {
      if (harness) {
        await harness.cleanup();
      }
    });

    it(
      'onRegister gathers host info and registers it as the slice initial',
      async () => {
        harness = await createTestHarness({
          prefix: 'catode-hostinfo-',
          plugins: [hostInfoPlugin],
          deviceName: 'lobby-pi',
        });
        await hostInfoPlugin.onRegister?.(harness.pluginContextFor<HostInfoConfig>('host-info'));
        const state = harness.store.slice<HostInfoState>('host-info').get();
        expect(state.name).toBe('lobby-pi');
        expect(state.hostname).toBeTruthy();
        expect(state.cpu?.arch).toBeTruthy();
        expect(state.cpu?.cores).toBeGreaterThan(0);
        expect(state).toHaveProperty('os');
        expect(state).toHaveProperty('sd');
        expect(state.network).toHaveProperty('interfaces');
        expect(state.network).toHaveProperty('primary');
      },
    );

    it(
      'honors the configured primary interface when it exists',
      async () => {
        const probe = await createTestHarness({ prefix: 'catode-hostinfo-probe-' });
        const probeInfo = await gatherHostInfo(
          DEFAULT_CONFIG,
          probe.managerContext.deviceName,
          probe.logger,
        );
        await probe.cleanup();
        const realIface = probeInfo.network.interfaces[0]?.name;
        if (realIface === undefined) {
          return;
        }

        harness = await createTestHarness({
          prefix: 'catode-hostinfo-cfg-',
          plugins: [hostInfoPlugin],
          configRaw: { 'host-info': { network: { interface: realIface } } },
        });
        await hostInfoPlugin.onRegister?.(harness.pluginContextFor<HostInfoConfig>('host-info'));
        const state = harness.store.slice<HostInfoState>('host-info').get();
        expect(state.network.primary).toBe(realIface);
        const flagged = state.network.interfaces.find((iface) => iface.primary);
        expect(flagged?.name).toBe(realIface);
      },
    );

    it(
      'reads CPU info from a configured `paths.cpuinfo` fixture',
      async () => {
        const tmp = await mkdtemp(join(
          tmpdir(),
          'catode-hostinfo-paths-',
        ));
        try {
          const cpuinfoFixture = join(
            tmp,
            'cpuinfo',
          );
          await writeFile(
            cpuinfoFixture,
            [
              'processor\t: 0',
              'model name\t: Synthetic Test CPU 9000',
              'Hardware\t: TestBoard-1',
              'Model\t: Lab Rig Mk II',
              '',
            ].join('\n'),
          );

          harness = await createTestHarness({
            prefix: 'catode-hostinfo-paths-',
            plugins: [hostInfoPlugin],
            configRaw: {
              'host-info': {
                paths: { cpuinfo: cpuinfoFixture },
              },
            },
          });
          await hostInfoPlugin.onRegister?.(harness.pluginContextFor<HostInfoConfig>('host-info'));
          const state = harness.store.slice<HostInfoState>('host-info').get();
          expect(state.cpu?.cpuDesc).toBe('Synthetic Test CPU 9000');
          expect(state.cpu?.hardwareDesc).toBe('TestBoard-1');
          expect(state.cpu?.model).toBe('Lab Rig Mk II');
        } finally {
          await removeTestDataDir(tmp);
        }
      },
    );

    it(
      'falls back to auto-detection when the configured interface does not exist',
      async () => {
        harness = await createTestHarness({
          prefix: 'catode-hostinfo-bad-cfg-',
          plugins: [hostInfoPlugin],
          configRaw: { 'host-info': { network: { interface: 'definitely-not-a-real-iface-xyz' } } },
        });
        await hostInfoPlugin.onRegister?.(harness.pluginContextFor<HostInfoConfig>('host-info'));
        const state = harness.store.slice<HostInfoState>('host-info').get();
        expect(state.network.primary).not.toBe('definitely-not-a-real-iface-xyz');
      },
    );

    it(
      'fails the boot when a configured paths.* override is unreadable',
      async () => {
        harness = await createTestHarness({
          prefix: 'catode-hostinfo-misconfig-',
          plugins: [hostInfoPlugin],
          configRaw: { 'host-info': { paths: { cid: '/definitely/not/a/real/cid/path' } } },
        });
        let caught: unknown;
        try {
          await hostInfoPlugin.onRegister?.(harness.pluginContextFor<HostInfoConfig>('host-info'));
          expect.unreachable('onRegister should throw on a misconfigured path');
        } catch (error) {
          caught = error;
        }
        expect(isAppError(caught)).toBe(true);
        if (isAppError(caught)) {
          expect(caught.name).toBe('HostInfoGatheringFailedError');
          expect(caught.component).toBe('plugin:host-info');
          expect(caught.cause).toBeDefined();
        }
      },
    );
  },
);

const address = (ip: string) => ({
  address: ip,
  netmask: '255.255.255.0',
  family: 'IPv4' as const,
  mac: '02:00:00:00:00:01',
  internal: false,
  cidr: `${ip}/24`,
});

const LOOPBACK = {
  ...address('127.0.0.1'),
  internal: true,
};

describe(
  'gatherNetworkInfo',
  () => {
    it(
      'lists external interfaces only and reports no warnings by default',
      async () => {
        const reading = await gatherNetworkInfo(
          undefined,
          undefined,
          {
            lo: [LOOPBACK],
            eth9: [address('10.0.0.5')],
          },
        );
        expect(reading.network.interfaces.map((iface) => iface.name)).toEqual(['eth9']);
        expect(reading.network.interfaces[0]?.addresses[0]?.address).toBe('10.0.0.5');
        expect(reading.warnings).toEqual([]);
      },
    );

    it(
      'names the primary interface\'s IPv4 address as the address to reach the host at',
      async () => {
        const reading = await gatherNetworkInfo(
          'eth9',
          undefined,
          {
            wlan0: [address('10.0.0.9')],
            eth9: [
              {
                ...address('fe80::1'),
                family: 'IPv6' as const,
                scopeid: 2,
              },
              {
                ...address('2001:db8::5'),
                family: 'IPv6' as const,
                scopeid: 0,
              },
              address('10.0.0.5'),
            ],
          },
        );
        expect(reading.network.primaryAddress).toBe('10.0.0.5');
      },
    );

    it(
      'names an IPv6 address that is not link-local when the primary interface has no IPv4 address, and none when it has link-local addresses only',
      async () => {
        const linkLocal = {
          ...address('fe80::1'),
          family: 'IPv6' as const,
          scopeid: 2,
        };
        const routable = {
          ...address('2001:db8::5'),
          family: 'IPv6' as const,
          scopeid: 0,
        };
        expect((await gatherNetworkInfo(
          undefined,
          undefined,
          {
            eth9: [
              linkLocal,
              routable,
            ],
          },
        )).network.primaryAddress).toBe('2001:db8::5');
        expect((await gatherNetworkInfo(
          undefined,
          undefined,
          {
            eth9: [
              linkLocal,
              address('169.254.7.7'),
            ],
          },
        )).network.primaryAddress).toBeNull();
      },
    );

    it(
      'is empty before any interface has an address',
      async () => {
        const reading = await gatherNetworkInfo(
          'wlan0',
          undefined,
          { lo: [LOOPBACK] },
        );
        expect(reading.network).toEqual({
          interfaces: [],
          primary: null,
          primaryAddress: null,
        });
        expect(reading.warnings).toEqual([]);
      },
    );

    it(
      'returns a warning instead of logging when the pinned interface is absent',
      async () => {
        const reading = await gatherNetworkInfo(
          'wlan0',
          undefined,
          { eth9: [address('10.0.0.5')] },
        );
        expect(reading.network.primary).toBe('eth9');
        expect(reading.warnings).toHaveLength(1);
        expect(reading.warnings[0]?.details).toMatchObject({ configInterface: 'wlan0' });
      },
    );
  },
);

describe(
  'refreshNetwork',
  () => {
    let harness: TestHarness;
    const changes: NetworkInfo[] = [];

    const withDhcpLease: NetworkInfo = {
      interfaces: [
        {
          name: 'wlan0',
          primary: true,
          addresses: [
            {
              family: 'IPv4',
              address: '192.168.1.50',
              netmask: '255.255.255.0',
              mac: '02:00:00:00:00:01',
              cidr: '192.168.1.50/24',
            },
          ],
        },
      ],
      primary: 'wlan0',
      primaryAddress: '192.168.1.50',
    };

    const reading = (network: NetworkInfo) => () => Promise.resolve({
      network,
      warnings: [],
    });

    const state = () => harness.store.slice<HostInfoState>('host-info').get();

    beforeEach(async () => {
      changes.length = 0;
      harness = await createTestHarness({
        prefix: 'catode-hostinfo-live-',
        plugins: [hostInfoPlugin],
      });
      await hostInfoPlugin.onRegister?.(harness.pluginContextFor<HostInfoConfig>('host-info'));
      harness.bus.on(
        'host-info:network-changed',
        ({ network }) => {
          changes.push(network);
        },
      );
    });

    afterEach(async () => {
      await harness.cleanup();
    });

    it(
      'replaces the network part when the interfaces changed and leaves the rest alone',
      async () => {
        const before = state();
        await refreshNetwork(
          harness.pluginContextFor<HostInfoConfig>('host-info'),
          reading(withDhcpLease),
        );
        expect(state().network).toEqual(withDhcpLease);
        expect(state().cpu).toBe(before.cpu);
        expect(state().name).toBe(before.name);
        expect(changes).toEqual([withDhcpLease]);
      },
    );

    it(
      'emits nothing and keeps the state object when nothing changed',
      async () => {
        const context = harness.pluginContextFor<HostInfoConfig>('host-info');
        await refreshNetwork(
          context,
          reading(withDhcpLease),
        );
        const settled = state();
        await refreshNetwork(
          context,
          reading(structuredClone(withDhcpLease)),
        );
        expect(state()).toBe(settled);
        expect(changes).toHaveLength(1);
      },
    );

    it(
      'keeps the last known state when a reading fails',
      async () => {
        const before = state();
        await expect(refreshNetwork(
          harness.pluginContextFor<HostInfoConfig>('host-info'),
          () => Promise.reject(new Error('route table unreadable')),
        )).rejects.toThrow('route table unreadable');
        expect(state()).toBe(before);
        expect(changes).toEqual([]);
      },
    );

    it(
      'reads the real interfaces by default without changing an unchanged state',
      async () => {
        const before = state();
        await refreshNetwork(harness.pluginContextFor<HostInfoConfig>('host-info'));
        expect(state()).toBe(before);
      },
    );
  },
);

describe(
  'gather check',
  () => {
    let dir: string;

    const runCheck = (paths: HostInfoConfig['paths']) => hostInfoPlugin.checks?.find((check) => check.name === 'gather')?.run({
      config: hostInfoConfigSchema.parse({ paths }),
      dataDir: dir,
      deviceName: 'test',
      logger: createLogger({ level: 'silent' }),
    });

    const fileWith = async (content: string): Promise<string> => {
      const path = join(
        dir,
        'source',
      );
      await writeFile(
        path,
        content,
      );
      return path;
    };

    beforeEach(async () => {
      dir = await mkdtemp(join(
        tmpdir(),
        'catode-hostinfo-check-',
      ));
    });

    afterEach(async () => {
      await rm(
        dir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'passes when the gathering that the start runs succeeds',
      async () => {
        expect(await runCheck({ cid: await fileWith('035344534333324780ffffffff00a5ff\n') })).toEqual({
          status: 'pass',
          message: 'host info gathered',
        });
      },
    );

    it.each([
      [
        'cpuinfo',
        'could not be read',
      ],
      [
        'cid',
        'does not exist',
      ],
      [
        'route',
        'could not be read',
      ],
    ] as const)(
      'throws the error of the start when paths.%s is set to a file that does not exist',
      async (
        key,
        reason,
      ) => {
        const missing = join(
          dir,
          'missing',
        );

        await expect(runCheck({ [key]: missing })).rejects.toThrow(`Configured paths.${key} '${missing}' ${reason}`);
      },
    );
  },
);
