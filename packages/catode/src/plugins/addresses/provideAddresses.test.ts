import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createReducer } from '@/core/storage';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { z } from '@/core/zod';
import type { HostInfoState } from '@/plugins/host-info';
import { provideAddresses } from './provideAddresses';
import type { AddressesState } from './types';
import { plugin as addressesPlugin } from './index';

const api = {
  name: 'api',
  title: 'REST API',
  protocol: 'http',
  host: '127.0.0.1',
  port: 5040,
  path: '/api/v1',
};

const ui = {
  name: 'ui',
  title: 'Web UI',
  protocol: 'http',
  host: '0.0.0.0',
  port: 5041,
  ui: true,
};

const networkAt = (primaryAddress: string | null): HostInfoState['network'] => ({
  interfaces: [],
  primary: primaryAddress === null ? null : 'eth0',
  primaryAddress,
});

const registerHost = (
  harness: TestHarness,
  primaryAddress: string | null,
): void => {
  harness.store.register<HostInfoState>({
    name: 'host-info',
    persistent: false,
    initialState: {
      name: 'lobby',
      hostname: 'lobby-pi',
      os: null,
      cpu: null,
      sd: null,
      network: networkAt(primaryAddress),
    },
    reducer: createReducer<HostInfoState>({
      'host-info:network-changed': (
        state,
        { network },
      ) => {
        state.network = network;
      },
    }),
  });
  harness.queries.register({
    name: 'host-info:get',
    slices: ['host-info'],
    schema: z.object({}),
    select: ({ 'host-info': hostInfo }: { 'host-info': HostInfoState }) => hostInfo,
  });
};

describe(
  'provideAddresses',
  () => {
    let harness: TestHarness;

    const setup = async (primaryAddress: string | null): Promise<void> => {
      harness = await createTestHarness({ prefix: 'catode-provide-addresses-' });
      registerHost(
        harness,
        primaryAddress,
      );
      await addressesPlugin.onRegister?.(harness.pluginContextFor('addresses'));
    };

    beforeEach(() => setup('192.168.1.20'));

    afterEach(() => harness.cleanup());

    const list = () => harness.store.slice<AddressesState>('addresses').get();

    it(
      'is what the addresses plugin provides as its method `provide`',
      () => {
        const acme = harness.pluginContextFor('acme');
        acme.methods.addresses.provide(
          acme,
          [api],
        );
        expect(Object.keys(list())).toEqual(['acme:api']);
      },
    );

    it(
      'stores an address under the plugin\'s name, not a page for a browser unless it says so',
      () => {
        provideAddresses(
          harness.pluginContextFor('acme'),
          [
            api,
            ui,
          ],
        );
        expect(list()).toEqual({
          'acme:api': {
            ...api,
            name: 'acme:api',
            provider: 'acme',
            ui: false,
            order: 0,
            url: 'http://127.0.0.1:5040/api/v1',
            localOnly: true,
          },
          'acme:ui': {
            ...ui,
            name: 'acme:ui',
            order: 0,
            provider: 'acme',
            url: 'http://192.168.1.20:5041',
            localOnly: false,
          },
        });
      },
    );

    it.each([
      [
        'every IPv4 interface',
        '0.0.0.0',
        'http://192.168.1.20:5041',
      ],
      [
        'every interface',
        '::',
        'http://192.168.1.20:5041',
      ],
      [
        'one address',
        '10.0.0.7',
        'http://10.0.0.7:5041',
      ],
      [
        'one IPv6 address',
        '2001:db8::5',
        'http://[2001:db8::5]:5041',
      ],
      [
        'a host name',
        'signage.example',
        'http://signage.example:5041',
      ],
    ])(
      'gives an address bound to %s a URL that is ready to use',
      (
        _what,
        host,
        url,
      ) => {
        provideAddresses(
          harness.pluginContextFor('acme'),
          [
            {
              ...ui,
              host,
            },
          ],
        );
        expect(list()['acme:ui']).toMatchObject({
          host,
          url,
          localOnly: false,
        });
      },
    );

    it(
      'uses the host\'s name while the host has no address, and the address once it has one',
      async () => {
        await harness.cleanup();
        await setup(null);
        provideAddresses(
          harness.pluginContextFor('acme'),
          [
            api,
            ui,
          ],
        );
        expect(list()['acme:ui']?.url).toBe('http://lobby-pi:5041');

        harness.bus.emit(
          'host-info:network-changed',
          { network: networkAt('10.0.0.5') },
        );
        expect(list()['acme:ui']?.url).toBe('http://10.0.0.5:5041');
        expect(list()['acme:api']?.url).toBe('http://127.0.0.1:5040/api/v1');

        provideAddresses(
          harness.pluginContextFor('other'),
          [ui],
        );
        expect(list()['other:ui']?.url).toBe('http://10.0.0.5:5041');
      },
    );

    it(
      'keeps the same state when the network changes and no URL does',
      () => {
        provideAddresses(
          harness.pluginContextFor('acme'),
          [api],
        );
        const before = list();
        harness.bus.emit(
          'host-info:network-changed',
          { network: networkAt('10.0.0.5') },
        );
        expect(list()).toBe(before);
      },
    );

    it(
      'replaces what the plugin provided before and leaves other plugins\' addresses',
      () => {
        provideAddresses(
          harness.pluginContextFor('acme'),
          [
            api,
            ui,
          ],
        );
        provideAddresses(
          harness.pluginContextFor('other'),
          [api],
        );
        provideAddresses(
          harness.pluginContextFor('acme'),
          [ui],
        );
        expect(Object.keys(list()).sort()).toEqual([
          'acme:ui',
          'other:api',
        ]);

        provideAddresses(
          harness.pluginContextFor('acme'),
          [],
        );
        expect(Object.keys(list())).toEqual(['other:api']);
      },
    );

    it(
      'emits nothing when the set is the one already provided',
      () => {
        const emitted = vi.fn();
        harness.bus.on(
          'addresses:provided',
          emitted,
        );
        provideAddresses(
          harness.pluginContextFor('acme'),
          [api],
        );
        provideAddresses(
          harness.pluginContextFor('acme'),
          [api],
        );
        expect(emitted).toHaveBeenCalledTimes(1);
      },
    );

    it.each([
      [
        'a name that is not lower-case letters, digits and dashes',
        {
          ...api,
          name: 'REST_API',
        },
        'name',
      ],
      [
        'a protocol that is not a URL scheme',
        {
          ...api,
          protocol: 'http://',
        },
        'protocol',
      ],
      [
        'a port outside 1 to 65535',
        {
          ...api,
          port: 0,
        },
        'port',
      ],
      [
        'a path without a leading slash',
        {
          ...api,
          path: 'api/v1',
        },
        'path',
      ],
    ])(
      'refuses %s',
      (
        _what,
        address,
        field,
      ) => {
        expect(() => provideAddresses(
          harness.pluginContextFor('acme'),
          [address],
        )).toThrow(new RegExp(`\\[plugin:acme\\] Plugin 'acme' provides invalid addresses: 0\\.${field}`));
        expect(list()).toEqual({});
      },
    );

    it(
      'refuses two addresses with one name',
      () => {
        expect(() => provideAddresses(
          harness.pluginContextFor('acme'),
          [
            api,
            api,
          ],
        )).toThrow(expect.objectContaining({ name: 'ProvidedAddressesInvalidError' }));
      },
    );

    it(
      'answers the query `addresses:get` with one address or nothing',
      () => {
        provideAddresses(
          harness.pluginContextFor('acme'),
          [api],
        );
        expect(harness.queries.read(
          'addresses:get',
          { name: 'acme:api' },
        )).toMatchObject({
          host: '127.0.0.1',
          port: 5040,
        });
        expect(harness.queries.read(
          'addresses:get',
          { name: 'acme:none' },
        )).toBeUndefined();
      },
    );
  },
);
