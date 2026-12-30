import {
  apiBaseUrl,
  request,
} from '@/api/client';
import { token } from '@/stores/session';
import type {
  QueryArgsParameter,
  QueryDescription,
  QueryMap,
  RemoteQueryResult,
} from '@catode/catode/wire';

export type QueryName = keyof QueryMap;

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
  ...[args]: QueryArgsParameter<K>
): Promise<RemoteQueryResult<K>> {
  const { result } = await request<{ result: RemoteQueryResult<K> }>(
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
