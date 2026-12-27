/** The place of each entry in the stacking order, lowest first: by `order`, then by name. */
export function rankByOrder(entries: readonly {
  name: string;
  order: number;
}[]): Record<string, number> {
  return Object.fromEntries([...entries]
    .sort((
      a,
      b,
    ) => a.order - b.order || a.name.localeCompare(b.name))
    .map((
      { name },
      index,
    ) => [
      name,
      index,
    ]));
}
