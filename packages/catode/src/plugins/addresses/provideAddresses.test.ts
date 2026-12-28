import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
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

describe(
  'provideAddresses',
  () => {
    let harness: TestHarness;

    beforeEach(async () => {
      harness = await createTestHarness({ prefix: 'catode-provide-addresses-' });
      await addressesPlugin.onRegister?.(harness.pluginContextFor('addresses'));
    });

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
          },
          'acme:ui': {
            ...ui,
            name: 'acme:ui',
            provider: 'acme',
          },
        });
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
