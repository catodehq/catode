import { queries } from '@/api/queries';
import type { QueryName } from '@/api/queries';
import { createLiveResource } from '@/lib/createLiveResource';
import type { LiveResource } from '@/lib/createLiveResource';
import type {
  QueryArgsParameter,
  RemoteQueryResult,
} from '@catode/catode/wire';

// Reads a query and reads it again when a slice it depends on changes. Which
// slices those are is the gateway's answer, not a list kept here.
export function createLiveQuery<K extends QueryName>(
  name: K,
  ...args: QueryArgsParameter<K>
): LiveResource<RemoteQueryResult<K>> {
  let slices: readonly string[] | undefined;
  return createLiveResource(
    async () => {
      const [
        result,
        descriptions,
      ] = await Promise.all([
        queries.read(
          name,
          ...args,
        ),
        queries.describe(),
      ]);
      slices = descriptions.find((query) => query.name === name)?.slices;
      return result;
    },
    (slice) => slices?.includes(slice) ?? true,
  );
}
