import type { Address } from '@catode/catode/wire';

/** The addresses a person opens in a browser, in the order of the splash's rows: by `order`, then by name. */
export const splashPages = (addresses: Record<string, Address>): Address[] => Object.values(addresses)
  .filter((address) => address.ui)
  .sort((
    a,
    b,
  ) => a.order - b.order || a.name.localeCompare(b.name));
