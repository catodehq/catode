import type { Entry } from '@/api/resources';

const textOf = (value: unknown): string => (typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value));

/** What a search over an entry looks at: its values, and no field names of its own. */
export const searchText = (entry: Entry): string => Object.values(entry).map(textOf)
  .join('\n')
  .toLowerCase();

export type RowBadge = {
  text: string;
  tone: 'on' | 'off';
};

/** The badge of a list row: the summary field when the resource names one, else whether the entry is enabled, when it says so. */
export function rowBadge(
  entry: Entry,
  summary: string | undefined,
): RowBadge | undefined {
  const { enabled } = entry;
  const tone = enabled === false ? 'off' : 'on';
  const value = summary === undefined ? undefined : entry[summary];
  if (value !== undefined && value !== null) {
    return {
      text: textOf(value),
      tone,
    };
  }
  return typeof enabled === 'boolean'
    ? {
        text: enabled ? 'enabled' : 'disabled',
        tone,
      }
    : undefined;
}

/** A form's values as the patch that makes the entry equal to them: an emptied field is `null`, which removes it. */
export function patchFrom(
  fields: readonly string[],
  key: string,
  values: Entry,
): Entry {
  return Object.fromEntries(fields.filter((field) => field !== key).map((field) => [
    field,
    values[field] ?? null,
  ]));
}
