import {
  createContext,
  useContext,
} from 'solid-js';
import type {
  CollectionDescription,
  ResourceDescription,
  ResourcePage,
} from '@/api/types';

/** A collection that asked for a generated page. */
export type PagedResource = CollectionDescription & { page: ResourcePage };

export const pagedResources = (all: ResourceDescription[] | undefined): PagedResource[] =>
  (all ?? []).filter((resource): resource is PagedResource => resource.kind === 'collection' && resource.page !== undefined);

export type PagesContextValue = {
  pages: () => PagedResource[];
  loading: () => boolean;
};

export const PagesContext = createContext<PagesContextValue>();

export function usePages(): PagesContextValue {
  const value = useContext(PagesContext);
  if (value === undefined) {
    throw new Error('The generated pages are only available inside the shell');
  }
  return value;
}

export const pluralOf = (page: ResourcePage): string => `${page.noun}s`;

export const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
