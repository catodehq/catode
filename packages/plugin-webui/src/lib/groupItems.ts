export type ItemGroup<T> = {
  name: string | undefined;
  items: T[];
};

/** Ungrouped items first, then the groups by name. */
export function groupItems<T>(
  items: readonly T[],
  groupOf: (item: T) => string | undefined,
): ItemGroup<T>[] {
  const groups = new Map<string | undefined, T[]>();
  for (const item of items) {
    const name = groupOf(item);
    groups.set(
      name,
      [
        ...groups.get(name) ?? [],
        item,
      ],
    );
  }
  return [...groups]
    .map(([
      name,
      grouped,
    ]) => ({
      name,
      items: grouped,
    }))
    .sort((
      a,
      b,
    ) => (a.name ?? '').localeCompare(b.name ?? ''));
}
