import type { Plugin } from '@/core/plugin';
import { replaceProvided } from '@/core/provided';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import { provideAddresses } from './provideAddresses';
import {
  reachableHost,
  urlOf,
} from './resolve';
import { addressRefSchema } from './schemas';
import type {
  AddressesMethods,
  AddressesState,
} from './types';

const methods: AddressesMethods = { provide: provideAddresses };

export const addressesResource: ResourceDescriptor = {
  name: 'addresses',
  slice: 'addresses',
  key: 'name',
  description: 'Where the parts of catode on this host listen, each with a URL that is ready to use',
  keySchema: addressRefSchema,
};

export const addressesPlugin: Plugin = {
  name: 'addresses',
  dependencies: ['host-info'],
  resources: [addressesResource],
  rendererSlices: ['addresses'],

  onRegister(context) {
    context.provideMethods(methods);
    const { hostname } = context.queries.read('host-info:get');

    context.store.register<AddressesState>({
      name: 'addresses',
      initialState: {},
      persistent: false,
      reducer: createReducer<AddressesState>({
        'addresses:provided': (
          state,
          {
            provider,
            addresses,
          },
        ) => replaceProvided(
          state,
          provider,
          addresses,
        ),
        'host-info:network-changed': (
          state,
          { network },
        ) => {
          const reachable = reachableHost({
            hostname,
            network,
          });
          for (const address of Object.values(state)) {
            address.url = urlOf(
              address,
              reachable,
            );
          }
        },
      }),
    });

    context.queries.register({
      name: 'addresses:get',
      description: 'One address by its name, `<plugin>:<name>`.',
      slices: ['addresses'],
      schema: z.object({ name: addressRefSchema }),
      select: (
        { addresses }: { addresses: AddressesState },
        { name },
      ) => addresses[name],
    });
  },
};
