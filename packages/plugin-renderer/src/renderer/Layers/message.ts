import type { Layer } from '@catode/catode/wire';

export type LayerMessage = {
  env: Record<string, unknown>;
  state: Record<string, unknown>;
};

/** What a layer's page is posted: its env, and each slice it names that the gateway sends. */
export function layerMessage(
  {
    env,
    slices,
  }: Pick<Layer, 'env' | 'slices'>,
  synced: Record<string, unknown>,
): LayerMessage {
  return {
    env: env ?? {},
    state: Object.fromEntries((slices ?? [])
      .filter((slice) => slice in synced)
      .map((slice) => [
        slice,
        synced[slice],
      ])),
  };
}
