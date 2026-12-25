import {
  stderr,
  stdout,
} from 'node:process';
import type {
  Argv,
  ToolContext,
} from '@/cli';
import { isPlainObject } from '@/core/utils';
import type { RestResult } from './client';
import {
  resolveRestBaseUrl,
  restRequest,
} from './client';

export const JSON_HEADERS = { 'content-type': 'application/json' };

export function jsonOption(y: Argv): Argv {
  return y.option(
    'json',
    {
      type: 'boolean',
      default: false,
      describe: 'Output JSON instead of YAML',
    },
  );
}

export function asJson(argv: unknown): boolean {
  return (argv as { json?: unknown }).json === true;
}

export async function runRead(
  ctx: ToolContext,
  path: string,
  json: boolean,
): Promise<void> {
  const base = await resolveRestBaseUrl(ctx.argv);
  await emit(
    await restRequest(`${base}/${path}`),
    json,
  );
}

export async function emit(
  result: RestResult,
  json: boolean,
): Promise<void> {
  if (!result.ok) {
    fail(result.error);
    return;
  }
  if (result.data === undefined) {
    stdout.write('ok\n');
    return;
  }
  stdout.write(`${await formatOutput(
    result.data,
    json,
  )}\n`);
}

async function formatOutput(
  data: unknown,
  json: boolean,
): Promise<string> {
  if (json) {
    return JSON.stringify(
      data,
      null,
      2,
    );
  }
  const { stringify } = await import('yaml');
  return stringify(data).trimEnd(); // yaml.stringify always appends a trailing newline.
}

export function parseJsonObject(
  raw: string,
  what = 'body',
): Record<string, unknown> | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    fail(`invalid JSON: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
  if (!isPlainObject(parsed)) {
    fail(`${what} must be a JSON object`);
    return undefined;
  }
  return parsed;
}

export function fail(message: string): void {
  stderr.write(`error: ${message}\n`);
  process.exitCode = 1;
}
