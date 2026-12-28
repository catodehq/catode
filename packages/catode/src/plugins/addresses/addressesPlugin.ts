import type { Plugin } from '@/core/plugin';
import { replaceProvided } from '@/core/provided';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import { provideAddresses } from './provideAddresses';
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
  description: 'Where the parts of catode on this host listen: protocol, host and port',
  keySchema: addressRefSchema,
};

export const addressesPlugin: Plugin = {
  name: 'addresses',
  resources: [addressesResource],

  onRegister(context) {
    context.provideMethods(methods);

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
