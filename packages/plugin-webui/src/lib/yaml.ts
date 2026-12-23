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
      error: `${label} must contain exactly one command, e.g. "outputs:refresh: { output: main }"`,
    };
  }
  return result;
}

export type StepsResult
  = | { ok: true;
    value: Mapping[]; }
    | { ok: false;
      error: string; };

export function stepsToYaml(steps: Mapping[]): string {
  return steps.length > 0 ? stringify(steps) : '';
}

export function parseSteps(text: string): StepsResult {
  const raw = text.trim();
  if (raw === '') {
    return {
      ok: true,
      value: [],
    };
  }
  let parsed: unknown;
  try {
    parsed = parse(raw);
  } catch {
    return {
      ok: false,
      error: 'Steps are not valid YAML',
    };
  }
  const isStep = (item: unknown): boolean => typeof item === 'object' && item !== null && !Array.isArray(item);
  if (!Array.isArray(parsed) || !parsed.every(isStep)) {
    return {
      ok: false,
      error: 'Steps must be a list, one command per item, e.g. "- outputs:refresh: { output: main }"',
    };
  }
  return {
    ok: true,
    value: parsed as Mapping[],
  };
}
