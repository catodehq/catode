import type { PluginContext } from '@/core/plugin';
import type { z } from '@/core/zod';
import type { addressDefinitionSchema } from './schemas';

/**
 * What a provider passes in. `host` is the host the plugin binds to, as configured
 * (`0.0.0.0` for every address of the host); `ui` marks a page a person opens in a browser.
 */
export type AddressDefinition = z.input<typeof addressDefinitionSchema>;

/** Where a part of catode listens while its service runs. Its name is `<plugin>:<name>`. */
export type Address = z.output<typeof addressDefinitionSchema> & { provider: string };

export type AddressesState = Record<string, Address>;

export type AddressesMethods = {
  /**
   * States where the calling plugin listens, as `<plugin name>:<address name>`. The list
   * is the plugin's complete set: each call replaces what the plugin provided before,
   * and an address that is left out is removed. `context` is the calling plugin's own.
   */
  provide: (
    context: PluginContext,
    addresses: readonly AddressDefinition[],
  ) => void;
};

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'addresses:provided': {
      provider: string;
      addresses: AddressesState;
    };
  }

  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface MethodMap {
    addresses: AddressesMethods;
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface QueryMap {
    'addresses:get': {
      args: { name: string };
      result: Address | undefined;
    };
  }
}
