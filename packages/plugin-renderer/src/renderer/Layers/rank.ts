import type { LayersState } from '@catode/catode/wire';

/** The place of each layer among the layers of its own level, lowest first: by `order`, then by name. */
export function rankLayers(layers: LayersState): Record<string, number> {
  const ordered = Object.values(layers).sort((
    a,
    b,
  ) => a.order - b.order || a.name.localeCompare(b.name));
  const countByLevel = new Map<string, number>();
  const ranks: Record<string, number> = {};
  for (const {
    name,
    level,
  } of ordered) {
    const rank = countByLevel.get(level) ?? 0;
    ranks[name] = rank;
    countByLevel.set(
      level,
      rank + 1,
    );
  }
  return ranks;
}
