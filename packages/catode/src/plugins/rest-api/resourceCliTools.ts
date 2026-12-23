import {
  stderr,
  stdout,
} from 'node:process';
import type {
  Argv,
  Tool,
  ToolContext,
} from '@/cli';
import type { Plugin } from '@/core/plugin';
import type {
  CollectionResource,
  SingletonResource,
} from '@/core/resource';
import type { RestResult } from './client';
import {
  resolveRestBaseUrl,
  restRequest,
} from './client';

const JSON_HEADERS = { 'content-type': 'application/json' };

export function resourceCliTools(plugins: Plugin[]): Tool[] {
  const customToolNames = new Set(plugins.flatMap((plugin) => plugin.tools ?? []).map((tool) => tool.name));
  const tools: Tool[] = [];
  for (const plugin of plugins) {
    for (const resource of plugin.resources ?? []) {
      if (customToolNames.has(resource.name)) {
        continue;
      }
      tools.push(resource.kind === 'singleton'
        ? singletonTool(resource)
        : collectionTool(resource));
    }
  }
  return tools;
}

function singletonTool(resource: SingletonResource): Tool {
  return {
    name: resource.name,
    description: resource.description ?? `Show ${resource.name} (via the REST API)`,
    builder: (yargs) => jsonOption(yargs),
    run: (
      argv,
      ctx,
    ) => runRead(
      ctx,
      resource.name,
      asJson(argv),
    ),
  };
}

function collectionTool(resource: CollectionResource): Tool {
  const {
    name,
    key,
    commands,
  } = resource;
  return {
    name,
    description: resource.description ?? `Manage ${name} (via the REST API)`,
    builder: (
      yargs: Argv,
      ctx: ToolContext,
    ) => {
      let y = jsonOption(yargs)
        .command(
          'list',
          `List all ${name}`,
          (sub) => sub,
          (argv) => runRead(
            ctx,
            name,
            asJson(argv),
          ),
        )
        .command(
          `get <${key}>`,
          `Get one by ${key}`,
          (sub) => keyPositional(
            sub,
            key,
          ),
          (argv) => runRead(
            ctx,
            `${name}/${encodeURIComponent(String(argv[key]))}`,
            asJson(argv),
          ),
        );
      if (commands?.create !== undefined) {
        y = y.command(
          'create <body>',
          `Create a ${name} entry from a JSON body`,
          (sub) => bodyPositional(sub),
          (argv) => runWrite(
            ctx,
            name,
            'POST',
            String(argv['body']),
            asJson(argv),
          ),
        );
      }
      if (commands?.update !== undefined) {
        y = y.command(
          `update <${key}> <body>`,
          `Update one by ${key} from a JSON patch`,
          (sub) => bodyPositional(keyPositional(
            sub,
            key,
          )),
          (argv) => runWrite(
            ctx,
            `${name}/${encodeURIComponent(String(argv[key]))}`,
            'PATCH',
            String(argv['body']),
            asJson(argv),
          ),
        );
      }
      if (commands?.delete !== undefined) {
        y = y.command(
          `delete <${key}>`,
          `Delete one by ${key}`,
          (sub) => {
            const positional = keyPositional(
              sub,
              key,
            );
            return resource.forceDelete === true
              ? positional.option(
                  'force',
                  {
                    type: 'boolean',
                    default: false,
                    describe: 'delete even when it is in use, and remove it there too',
                  },
                )
              : positional;
          },
          (argv) => runDelete(
            ctx,
            name,
            String(argv[key]),
            asJson(argv),
            argv['force'] === true,
          ),
        );
      }
      return y
        .demandCommand(
          1,
          `Specify a sub-command (list, get, …).`,
        )
        .strictCommands();
    },
  };
}

function keyPositional(
  y: Argv,
  key: string,
): Argv {
  return y.positional(
    key,
    {
      type: 'string',
      demandOption: true,
      describe: `the ${key}`,
    },
  );
}

function bodyPositional(y: Argv): Argv {
  return y.positional(
    'body',
    {
      type: 'string',
      demandOption: true,
      describe: 'JSON request body',
    },
  );
}

function jsonOption(y: Argv): Argv {
  return y.option(
    'json',
    {
      type: 'boolean',
      default: false,
      describe: 'Output JSON instead of YAML',
    },
  );
}

function asJson(argv: unknown): boolean {
  return (argv as { json?: unknown }).json === true;
}

async function runRead(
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

async function runWrite(
  ctx: ToolContext,
  path: string,
  method: 'POST' | 'PATCH',
  body: string,
  json: boolean,
): Promise<void> {
  const parsed = parseJsonObject(body);
  if (parsed === undefined) {
    return;
  }
  const base = await resolveRestBaseUrl(ctx.argv);
  await emit(
    await restRequest(
      `${base}/${path}`,
      {
        method,
        headers: JSON_HEADERS,
        body: JSON.stringify(parsed),
      },
    ),
    json,
  );
}

async function runDelete(
  ctx: ToolContext,
  name: string,
  id: string,
  json: boolean,
  force: boolean,
): Promise<void> {
  const base = await resolveRestBaseUrl(ctx.argv);
  const result = await restRequest(
    `${base}/${name}/${encodeURIComponent(id)}${force ? '?force=true' : ''}`,
    { method: 'DELETE' },
  );
  if (!result.ok) {
    fail(result.error);
    return;
  }
  if (!json) {
    stdout.write(`removed ${id}\n`);
  }
}

async function emit(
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

function parseJsonObject(raw: string): Record<string, unknown> | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    fail(`invalid JSON: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    fail('body must be a JSON object');
    return undefined;
  }
  return parsed as Record<string, unknown>;
}

function fail(message: string): void {
  stderr.write(`error: ${message}\n`);
  process.exitCode = 1;
}
