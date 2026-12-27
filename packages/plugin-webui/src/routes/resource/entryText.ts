import type { Entry } from '@/api/resources';
import { valueText } from '@/lib/format';
import type { JsonSchema } from '@/lib/jsonSchema';

/** What a search over an entry looks at: its values, and no field names of its own. */
export const searchText = (entry: Entry): string => Object.values(entry).map(valueText)
  .join('\n')
  .toLowerCase();

/** A field as a person reads it in running text: its title in lower case, or its name. */
export const fieldLabel = (
  schema: JsonSchema,
  field: string,
): string => (schema.properties?.[field]?.title ?? field).toLowerCase();

/** The line under a row's title: the value of the field the page names, when the entry has one. */
export function rowText(
  entry: Entry,
  field: string,
): string | undefined {
  const value = entry[field];
  return value === undefined || value === null || value === '' ? undefined : valueText(value);
}

export type RowBadge = {
  text: string;
  tone: 'on' | 'off';
};

/** The badges of a list row, one per field the page names that the entry has a value in. */
export function rowBadges(
  entry: Entry,
  fields: readonly string[],
  schema: JsonSchema,
): RowBadge[] {
  return fields.flatMap((field): RowBadge[] => {
    const value = entry[field];
    if (value === undefined || value === null) {
      return [];
    }
    if (typeof value !== 'boolean') {
      return [
        {
          text: valueText(value),
          tone: 'off',
        },
      ];
    }
    const label = fieldLabel(
      schema,
      field,
    );
    return [
      {
        text: value ? label : `not ${label}`,
        tone: value ? 'on' : 'off',
      },
    ];
  });
}

/** A form's values as the patch that makes the entry equal to them: an emptied field is `null`, which removes it. */
export const patchFrom = (
  fields: readonly string[],
  values: Entry,
): Entry => Object.fromEntries(fields.map((field) => [
  field,
  values[field] ?? null,
]));
