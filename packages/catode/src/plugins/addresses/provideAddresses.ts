import { isDeepStrictEqual } from 'node:util';
import type { PluginContext } from '@/core/plugin';
import {
  providedBy,
  uniqueNames,
} from '@/core/provided';
import { describeIssues } from '@/core/utils';
import { z } from '@/core/zod';
import {
  isLoopbackHost,
  reachableHost,
  urlOf,
} from './resolve';
import { addressDefinitionSchema } from './schemas';
import type {
  AddressDefinition,
  AddressesState,
} from './types';

const definitionsSchema = z.array(addressDefinitionSchema).superRefine(uniqueNames('address'));

export function provideAddresses(
  context: PluginContext,
  addresses: readonly AddressDefinition[],
): void {
  const provider = context.pluginName;
  const result = definitionsSchema.safeParse(addresses);
  if (!result.success) {
    throw context.createError({
      name: 'ProvidedAddressesInvalidError',
      message: `Plugin '${provider}' provides invalid addresses: ${describeIssues(result.error)}`,
      cause: result.error,
    });
  }

  const reachable = reachableHost(context.queries.read('host-info:get'));
  const provided: AddressesState = Object.fromEntries(result.data.map((definition) => {
    const name = `${provider}:${definition.name}`;
    return [
      name,
      {
        ...definition,
        name,
        provider,
        url: urlOf(
          definition,
          reachable,
        ),
        localOnly: isLoopbackHost(definition.host),
      },
    ];
  }));

  if (isDeepStrictEqual(
    providedBy(
      context.store.slice<AddressesState>('addresses').get(),
      provider,
    ),
    provided,
  )) {
    return;
  }
  context.bus.emit(
    'addresses:provided',
    {
      provider,
      addresses: provided,
    },
  );
}
