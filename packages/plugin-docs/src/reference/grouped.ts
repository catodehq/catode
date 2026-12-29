import type { ReferenceCommand } from './types';

/** By owner, in alphabetical order, with what belongs to no plugin last. */
export function groupedByPlugin<T extends ReferenceCommand>(operations: T[]): {
  plugin: string;
  operations: T[];
}[] {
  const plugins = [...new Set(operations.map((operation) => operation.plugin))]
    .sort((
      a,
      b,
    ) => Number(a === 'core') - Number(b === 'core') || a.localeCompare(b));
  return plugins.map((plugin) => ({
    plugin,
    operations: operations.filter((operation) => operation.plugin === plugin),
  }));
}
