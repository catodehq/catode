import type { Address } from '@catode/catode/wire';

const FIRST_ROWS = [
  'webui:ui',
  'docs:site',
];

const rowOf = (name: string): number => {
  const row = FIRST_ROWS.indexOf(name);
  return row === -1 ? FIRST_ROWS.length : row;
};

/** The addresses a person opens in a browser, in the order of the splash's rows: `FIRST_ROWS`, then the others by name. */
export const splashPages = (addresses: Record<string, Address>): Address[] => Object.values(addresses)
  .filter((address) => address.ui)
  .sort((
    a,
    b,
  ) => rowOf(a.name) - rowOf(b.name) || a.name.localeCompare(b.name));
