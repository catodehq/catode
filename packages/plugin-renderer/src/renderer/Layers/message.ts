import type {
  Layer,
  LayerPageMessage,
} from '@catode/catode/wire';

/** What a layer's page is posted: its variables, and each slice it names that the gateway sends. */
export function layerMessage(
  {
    variables,
    slices,
  }: Pick<Layer, 'variables' | 'slices'>,
  synced: Record<string, unknown>,
): LayerPageMessage {
  return {
    variables: variables ?? {},
    state: Object.fromEntries((slices ?? [])
      .filter((slice) => slice in synced)
      .map((slice) => [
        slice,
        synced[slice],
      ])),
  };
}
