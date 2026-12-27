import {
  parse,
  stringify,
} from 'yaml';

export type Mapping = Record<string, unknown>;

type Parsed<T>
  = | { ok: true;
    value: T | undefined; }
    | { ok: false;
      error: string; };

export type ParseResult = Parsed<Mapping>;

const isMapping = (value: unknown): value is Mapping => typeof value === 'object' && value !== null && !Array.isArray(value);

const isList = (value: unknown): value is unknown[] => Array.isArray(value);

export function mappingToYaml(value: Mapping | undefined): string {
  return value !== undefined && Object.keys(value).length > 0 ? stringify(value) : '';
}

export function listToYaml(value: readonly unknown[] | undefined): string {
  return value === undefined ? '' : stringify(value);
}

function parseAs<T>(
  text: string,
  label: string,
  fits: (value: unknown) => value is T,
  expected: string,
): Parsed<T> {
  const raw = text.trim();
  if (raw === '') {
    return {
      ok: true,
      value: undefined,
    };
  }
  let parsed: unknown;
  try {
    parsed = parse(raw);
  } catch {
    return {
      ok: false,
      error: `${label} is not valid YAML`,
    };
  }
  if (!fits(parsed)) {
    return {
      ok: false,
      error: `${label} must be ${expected}`,
    };
  }
  return {
    ok: true,
    value: parsed,
  };
}

export const parseMapping = (
  text: string,
  label: string,
): ParseResult => parseAs(
  text,
  label,
  isMapping,
  'a mapping of keys to values',
);

export const parseList = (
  text: string,
  label: string,
): Parsed<unknown[]> => parseAs(
  text,
  label,
  isList,
  'a list',
);

export function parseCommandEnvelope(
  text: string,
  label: string,
): ParseResult {
  const result = parseMapping(
    text,
    label,
  );
  if (!result.ok) {
    return result;
  }
  const keys = Object.keys(result.value ?? {});
  if (keys.length !== 1) {
    return {
      ok: false,
      error: `${label} must contain exactly one command, e.g. "outputs:refresh: { output: main }"`,
    };
  }
  return result;
}
