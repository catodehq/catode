import {
  stderr,
  stdout,
} from 'node:process';
import type {
  Argv,
  ToolContext,
} from '@/cli';
import { isPlainObject } from '@/core/utils';
import type {
  GatewayClient,
  GatewayRequest,
  GatewayResult,
} from './client';
import { gatewayClient } from './client';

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

export async function runRequest(
  ctx: ToolContext,
  path: string,
  json: boolean,
  request?: GatewayRequest,
): Promise<void> {
  const gateway = await gatewayClient(ctx.argv);
  await emit(
    await gateway.request(
      path,
      request,
    ),
    json,
  );
}

/** Runs one command or query with args given as JSON text and prints what it returned. */
export async function runOperation(
  ctx: ToolContext,
  rawArgs: string,
  json: boolean,
  run: (gateway: GatewayClient, args: Record<string, unknown>) => Promise<GatewayResult>,
): Promise<void> {
  const args = parseJsonObject(
    rawArgs,
    'args',
  );
  if (args === undefined) {
    return;
  }
  await emit(
    await run(
      await gatewayClient(ctx.argv),
      args,
    ),
    json,
  );
}

export async function emit(
  result: GatewayResult,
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
