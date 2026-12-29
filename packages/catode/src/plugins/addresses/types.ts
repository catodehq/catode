import type { PluginContext } from '@/core/plugin';
import type { z } from '@/core/zod';
import type { addressDefinitionSchema } from './schemas';

/**
 * What a provider passes in. `host` is the host the plugin binds to, as configured
 * (`0.0.0.0` for every address of the host); `ui` marks a page a person opens in a browser.
 * `order` is the entry's place in a list a person reads: lower first, then by name.
 */
export type AddressDefinition = z.input<typeof addressDefinitionSchema>;

/**
 * Where a part of catode listens while its service runs. Its name is `<plugin>:<name>`.
 * `url` is ready to use: a host bound to every interface is replaced by the address of the
 * gateway's host, and follows it when it changes. `localOnly` says the address is bound to
 * loopback, so `url` works on the gateway's host and nowhere else.
 */
export type Address = z.output<typeof addressDefinitionSchema> & {
  provider: string;
  url: string;
  localOnly: boolean;
};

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

  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface RendererStateMap {
    addresses: AddressesState;
  }
}
