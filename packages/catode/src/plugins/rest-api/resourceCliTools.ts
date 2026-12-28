import { stdout } from 'node:process';
import type {
  Argv,
  Tool,
  ToolContext,
} from '@/cli';
import type { Plugin } from '@/core/plugin';
import type {
  CollectionResource,
  GeneratedVerb,
  SingletonResource,
} from '@/core/resource';
import { gatewayClient } from './client';
import {
  asJson,
  fail,
  jsonOption,
  parseJsonObject,
  runRequest,
} from './cliOutput';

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
    ) => runRequest(
      ctx,
      `/${resource.name}`,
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
      const verbs: Record<GeneratedVerb, string> = {
        list: 'list',
        get: `get <${key}>`,
        create: 'create <body>',
        update: `update <${key}> <body>`,
        delete: `delete <${key}>`,
      };
      let y = jsonOption(yargs)
        .command(
          verbs.list,
          `List all ${name}`,
          (sub) => sub,
          (argv) => runRequest(
            ctx,
            `/${name}`,
            asJson(argv),
          ),
        )
        .command(
          verbs.get,
          `Get one by ${key}`,
          (sub) => keyPositional(
            sub,
            key,
          ),
          (argv) => runRequest(
            ctx,
            `/${name}/${encodeURIComponent(String(argv[key]))}`,
            asJson(argv),
          ),
        );
      if (commands?.create !== undefined) {
        y = y.command(
          verbs.create,
          `Create an entry in ${name}`,
          (sub) => bodyPositional(sub),
          (argv) => runWrite(
            ctx,
            `/${name}`,
            'POST',
            String(argv['body']),
            asJson(argv),
          ),
        );
      }
      if (commands?.update !== undefined) {
        y = y.command(
          verbs.update,
          `Update one by ${key}. Only the specified fields change.`,
          (sub) => bodyPositional(keyPositional(
            sub,
            key,
          )),
          (argv) => runWrite(
            ctx,
            `/${name}/${encodeURIComponent(String(argv[key]))}`,
            'PATCH',
            String(argv['body']),
            asJson(argv),
          ),
        );
      }
      if (commands?.delete !== undefined) {
        y = y.command(
          verbs.delete,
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
                    describe: 'Delete it even if it is in use, and remove it from where it is used',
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
      for (const action of Object.keys(resource.actions ?? {})) {
        y = y.command(
          `${action} <${key}>`,
          `Run ${action} on one by ${key}`,
          (sub) => keyPositional(
            sub,
            key,
          ),
          (argv) => runRequest(
            ctx,
            `/${name}/${encodeURIComponent(String(argv[key]))}/${action}`,
            asJson(argv),
            { method: 'POST' },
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
      describe: `The ${key}`,
    },
  );
}

function bodyPositional(y: Argv): Argv {
  return y.positional(
    'body',
    {
      type: 'string',
      demandOption: true,
      describe: 'Data as a JSON object',
    },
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
  await runRequest(
    ctx,
    path,
    json,
    {
      method,
      body: parsed,
    },
  );
}

async function runDelete(
  ctx: ToolContext,
  name: string,
  id: string,
  json: boolean,
  force: boolean,
): Promise<void> {
  const gateway = await gatewayClient(ctx.argv);
  const result = await gateway.request(
    `/${name}/${encodeURIComponent(id)}${force ? '?force=true' : ''}`,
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
