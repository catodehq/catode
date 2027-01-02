import {
  createContext,
  useContext,
} from 'solid-js';
import type {
  CollectionDescription,
  ResourceDescription,
  ResourcePage,
} from '@/api/types';
import {
  asSchema,
  pickProperties,
} from '@/lib/jsonSchema';
import type { JsonSchema } from '@/lib/jsonSchema';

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

export const CurrentPageContext = createContext<PagedResource>();

/** The resource of the current route, below `ResourceLayout`. */
export function useResource(): PagedResource {
  const value = useContext(CurrentPageContext);
  if (value === undefined) {
    throw new Error('The resource of a generated page is only available inside its layout');
  }
  return value;
}

/** The slices a page's entries depend on: the resource's own, and those its computed fields are read from. */
export const pageSlices = (resource: CollectionDescription): string[] => [
  ...new Set([
    resource.slice,
    ...resource.computed.flatMap((field) => field.slices),
  ]),
];

export const pluralOf = (page: ResourcePage): string => `${page.noun}s`;

export const iconOf = (page: ResourcePage): string => page.icon ?? 'list_alt';

/** The fields of an entry: what its create form asks for, or without one what a patch takes. */
export const entrySchema = (resource: CollectionDescription): JsonSchema => asSchema(resource.create?.schema ?? resource.update?.schema);

/** The fields a patch takes. An entry's key is not one of them. */
export const patchFields = (resource: CollectionDescription): string[] => Object.keys(asSchema(resource.update?.schema).properties ?? {});

/** The entry's fields that can be changed, described as the create form describes them. */
export const editSchema = (resource: CollectionDescription): JsonSchema => pickProperties(
  entrySchema(resource),
  patchFields(resource),
);
