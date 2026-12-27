import type { Layer } from '@catode/catode/wire';

/** What a layer's page is posted: its env, and each slice it names that the gateway sends. */
export function layerMessage(
  {
    env,
    slices,
  }: Pick<Layer, 'env' | 'slices'>,
  synced: Record<string, unknown>,
): {
  env: Record<string, unknown>;
  state: Record<string, unknown>;
} {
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
