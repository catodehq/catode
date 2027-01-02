import type { Entry } from '@/api/resources';
import { valueText } from '@/lib/format';
import type { JsonSchema } from '@/lib/jsonSchema';
import {
  listToYaml,
  mappingToYaml,
} from '@/lib/yaml';
import type { Mapping } from '@/lib/yaml';

/** A name as a label: `replace-token` is "Replace token". */
export function nameLabel(name: string): string {
  const words = name.replaceAll(
    '-',
    ' ',
  );
  return words.charAt(0).toUpperCase() + words.slice(1);
}

type ComputedField = {
  name: string;
  description?: string;
};

export type ComputedRow = {
  label: string;
  text: string;
  description?: string;
};

const computedText = (value: unknown): string => {
  if (Array.isArray(value)) {
    return listToYaml(value).trimEnd();
  }
  return typeof value === 'object' ? mappingToYaml(value as Mapping).trimEnd() : valueText(value);
};

/** The computed fields of an entry as rows to show: one per field the entry has a value in. */
export function computedRows(
  entry: Entry,
  computed: readonly ComputedField[],
): ComputedRow[] {
  return computed.flatMap((field): ComputedRow[] => {
    const value = entry[field.name];
    if (value === undefined || value === null) {
      return [];
    }
    return [
      {
        label: nameLabel(field.name),
        text: computedText(value),
        ...(field.description === undefined ? {} : { description: field.description }),
      },
    ];
  });
}

/** An entry without its computed fields: what is stored. */
export function storedPart(
  entry: Entry,
  computed: readonly ComputedField[],
): Entry {
  const names = new Set(computed.map((field) => field.name));
  return Object.fromEntries(Object.entries(entry).filter(([name]) => !names.has(name)));
}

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
