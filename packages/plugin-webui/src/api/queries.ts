import {
  apiBaseUrl,
  request,
} from '@/api/client';
import { token } from '@/stores/session';
import type {
  QueryDescription,
  QueryMap,
} from '@catode/catode/wire';

export type QueryName = keyof QueryMap;

export type QueryArgs<K extends QueryName> = Record<string, never> extends QueryMap[K]['args']
  ? [args?: QueryMap[K]['args']]
  : [args: QueryMap[K]['args']];

// JSON has no `undefined`: the gateway answers `null` where the query returned none.
export type QueryResult<K extends QueryName> = undefined extends QueryMap[K]['result']
  ? Exclude<QueryMap[K]['result'], undefined> | null
  : QueryMap[K]['result'];

// The listing depends on the gateway and on who asks, so it is kept per pair.
let listing: {
  source: string;
  descriptions: Promise<QueryDescription[]>;
} | undefined;

function describe(): Promise<QueryDescription[]> {
  const source = `${apiBaseUrl()} ${token() ?? ''}`;
  if (listing?.source !== source) {
    const descriptions = request<QueryDescription[]>(
      'GET',
      '/queries',
    );
    listing = {
      source,
      descriptions,
    };
    descriptions.catch(() => {
      if (listing?.descriptions === descriptions) {
        listing = undefined;
      }
    });
  }
  return listing.descriptions;
}

async function read<K extends QueryName>(
  name: K,
  ...[args]: QueryArgs<K>
): Promise<QueryResult<K>> {
  const { result } = await request<{ result: QueryResult<K> }>(
    'POST',
    '/queries',
    { [name]: args ?? {} },
  );
  return result;
}

export const queries = {
  describe,
  read,
};
