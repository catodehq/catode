import yargs from 'yargs';
import type { Plugin } from '@/core/plugin';
import type {
  App,
  CreateAppOptions,
} from '@/createApp';
import { createApp } from '@/createApp';
import { createError } from '@/lib/errors';
import { doctorTool } from '@/tools/doctor';
import { gatewayTool } from '@/tools/gateway';
import { pluginsTool } from '@/tools/plugins';
import { replTool } from '@/tools/repl';
import { updateTool } from '@/tools/update';
import { version } from '../../package.json';
import { addServiceCommands } from './serviceCommands';
import type {
  RunCliOptions,
  Tool,
  ToolContext,
} from './types';

export const BUILTIN_TOOLS: readonly Tool[] = [
  gatewayTool,
  doctorTool,
  replTool,
  pluginsTool,
  updateTool,
];

export async function runCli(options: RunCliOptions): Promise<void> {
  const registry = collectTools(
    options.plugins,
    options.tools ?? [],
  );

  const failureState = { failed: false };

  let parser = yargs(options.argv)
    .scriptName('catode')
    .strictCommands()
    .demandCommand(
      1,
      'Specify a tool to run. See --help for the list.',
    )
    .help()
    .version(version)
    .exitProcess(false)
    .fail((
      msg,
      err,
      y,
    ) => {
      failureState.failed = true;
      y.showHelp('error');
      process.stderr.write('\n');
      if (msg !== null && msg !== undefined && msg !== '') {
        process.stderr.write(`${msg}\n`);
      }
      if (err) {
        process.stderr.write(`${err.message}\n`);
      }
      process.exitCode = 1;
    });

  const ctx = buildToolContext(
    options.plugins,
    options.optionalPlugins ?? [],
    options.argv,
    [...registry.values()],
  );
  for (const tool of registry.values()) {
    parser = registerToolCommand(
      parser,
      tool,
      ctx,
      failureState,
    );
  }

  await parser.parseAsync();
}

function registerToolCommand(
  parser: ReturnType<typeof yargs>,
  tool: Tool,
  ctx: ToolContext,
  failureState: { failed: boolean },
): ReturnType<typeof yargs> {
  const { service } = tool;
  return parser.command(
    tool.name,
    tool.description,
    (sub) => {
      const built = tool.builder
        ? tool.builder(
            sub,
            ctx,
          )
        : sub;
      return service === undefined
        ? built
        : addServiceCommands(
            built,
            {
              ...tool,
              service,
            },
          );
    },
    async (argv) => {
      if (failureState.failed) {
        return;
      }
      if (tool.run === undefined) {
        process.stderr.write(`Tool '${tool.name}' requires a sub-command. See --help.\n`);
        process.exitCode = 1;
        return;
      }
      const result = await tool.run(
        argv,
        ctx,
      );
      if (typeof result === 'number') {
        process.exitCode = result;
      }
    },
  );
}

function collectTools(
  plugins: Plugin[],
  explicit: Tool[],
): Map<string, Tool> {
  const registry = new Map<string, Tool>();
  const sources = new Map<string, string>();

  const tryAdd = (
    tool: Tool,
    source: string,
  ): void => {
    const existing = sources.get(tool.name);
    if (existing !== undefined) {
      throw createError({
        name: 'ToolConflictError',
        component: 'command',
        message: `Tool '${tool.name}' from ${source} conflicts with prior registration from ${existing}`,
        metadata: {
          name: tool.name,
          source,
          existing,
        },
      });
    }
    registry.set(
      tool.name,
      tool,
    );
    sources.set(
      tool.name,
      source,
    );
  };

  for (const tool of BUILTIN_TOOLS) {
    tryAdd(
      tool,
      'built-in',
    );
  }
  for (const plugin of plugins) {
    for (const tool of plugin.tools ?? []) {
      tryAdd(
        tool,
        `plugin:${plugin.name}`,
      );
    }
  }
  for (const tool of explicit) {
    tryAdd(
      tool,
      'explicit',
    );
  }
  return registry;
}

function buildToolContext(
  plugins: Plugin[],
  optionalPlugins: readonly string[],
  rawArgv: string[],
  tools: readonly Tool[],
): ToolContext {
  return {
    plugins,
    optionalPlugins,
    tools,
    argv: rawArgv,
    buildApp: (overrides?: Partial<CreateAppOptions>): Promise<App> => createApp({
      argv: rawArgv,
      plugins,
      ...overrides,
    }),
  };
}
