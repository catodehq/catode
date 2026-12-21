import {
  parse,
  stringify,
} from 'yaml';

export type Mapping = Record<string, unknown>;

export type ParseResult
  = | { ok: true;
    value: Mapping | undefined; }
    | { ok: false;
      error: string; };

export function mappingToYaml(value: Mapping | undefined): string {
  return value !== undefined && Object.keys(value).length > 0 ? stringify(value) : '';
}

export function parseMapping(
  text: string,
  label: string,
): ParseResult {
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
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      error: `${label} must be a mapping of keys to values`,
    };
  }
  return {
    ok: true,
    value: parsed as Mapping,
  };
}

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
      error: `${label} must contain exactly one command, e.g. "scripts:run: { name: reboot }"`,
    };
  }
  return result;
}
