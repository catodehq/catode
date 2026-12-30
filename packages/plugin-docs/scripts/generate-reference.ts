/**
 * Writes src/reference/generated.json: every built-in plugin with what it registers.
 *
 * It starts a real catode with the plugins' `onStart` hooks taken out, so everything is
 * registered and nothing listens. What a plugin registers only under some config is
 * switched on below, because the reference lists what catode can do, not what it does by default.
 */
import {
  mkdir,
  mkdtemp,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import {
  dirname,
  join,
  resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import { version } from '../../catode/package.json';
import { createLogger } from '../../catode/src/core/logger';
import type {
  Plugin,
  PluginContext,
} from '../../catode/src/core/plugin';
import type { Slice } from '../../catode/src/core/storage';
import { z } from '../../catode/src/core/zod';
import { createApp } from '../../catode/src/createApp';
import { defaultPlugins } from '../../catode/src/defaultPlugins';
import { plugin as rendererPlugin } from '../../plugin-renderer/plugin/plugin';
import { plugin as webuiPlugin } from '../../plugin-webui/plugin/plugin';
import { plugin as docsPlugin } from '../plugin/plugin';
import type {
  JsonSchema,
  Reference,
  ReferencePlugin,
  ReferenceSlice,
} from '../src/reference/types';
import { describeEvents } from './describe-events';

const here = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(
  here,
  '../src/reference/generated.json',
);
const servicePackage = resolve(
  here,
  '../../catode',
);

const CONFIG_THAT_REGISTERS_EVERYTHING = {
  auth: { enabled: true },
  'host-control': {
    reboot: 'true',
    shutdown: 'true',
  },
};

/** Plugins of this repository that are installed separately. Their config is documented, they are not started. */
const SEPARATE_PLUGINS = [
  {
    package: '@catode/plugin-webui',
    plugin: webuiPlugin,
  },
  {
    package: '@catode/plugin-renderer',
    plugin: rendererPlugin,
  },
  {
    package: '@catode/plugin-docs',
    plugin: docsPlugin,
  },
];

const jsonSchema = (schema: z.ZodType): JsonSchema => z.toJSONSchema(
  schema,
  {
    io: 'input',
    unrepresentable: 'any',
  },
) as JsonSchema;

const scratch = await mkdtemp(join(
  tmpdir(),
  'catode-docs-',
));
try {
  // The services plugin registers its command only in an installation the installer made.
  const installed = join(
    scratch,
    'app/node_modules/@catode',
  );
  await mkdir(
    installed,
    { recursive: true },
  );
  await symlink(
    servicePackage,
    join(
      installed,
      'catode',
    ),
  );
  process.env['CATODE_HOME'] = scratch;

  const recorded = new Map<string, ReferencePlugin>();
  const rendererSlices = new Set(defaultPlugins.flatMap((plugin) => plugin.rendererSlices ?? []) as string[]);

  const describeSlice = (slice: Slice<unknown>): ReferenceSlice => ({
    name: slice.name,
    persistent: slice.persistent === true,
    sentToRenderers: rendererSlices.has(slice.name),
  });

  const recording = (plugin: Plugin): Plugin => {
    const entry: ReferencePlugin = {
      name: plugin.name,
      dependencies: plugin.dependencies ?? [],
      slices: [],
      commands: [],
      queries: [],
      methods: [],
      tools: (plugin.tools ?? []).map(({
        name,
        description,
      }) => ({
        name,
        description,
      })),
      resources: (plugin.resources ?? []).map((resource) => ({
        name: resource.name,
        ...(resource.description === undefined ? {} : { description: resource.description }),
      })),
    };
    recorded.set(
      plugin.name,
      entry,
    );
    const {
      onRegister,
      onStart: _onStart,
      onStop: _onStop,
      ...rest
    } = plugin;
    return {
      ...rest,
      async onRegister(context: PluginContext) {
        const before = {
          commands: new Set(context.commands.getDefinitions().map(({ name }) => name)),
          queries: new Set(context.queries.describe().map(({ name }) => name)),
        };
        const store = new Proxy(
          context.store,
          {
            get(
              target,
              key,
            ) {
              if (key === 'register') {
                return (slice: Slice<unknown>) => {
                  entry.slices.push(describeSlice(slice));
                  return target.register(slice);
                };
              }
              const value = Reflect.get(
                target,
                key,
                target,
              ) as unknown;
              return typeof value === 'function' ? value.bind(target) as unknown : value;
            },
          },
        );
        await onRegister?.call(
          plugin,
          {
            ...context,
            store,
            provideMethods: (methods) => {
              entry.methods.push(...Object.keys(methods));
              context.provideMethods(methods);
            },
          },
        );
        entry.commands = context.commands.getDefinitions()
          .map(({ name }) => name)
          .filter((name) => !before.commands.has(name));
        entry.queries = context.queries.describe()
          .map(({ name }) => name)
          .filter((name) => !before.queries.has(name));
      },
    };
  };

  const app = await createApp({
    plugins: defaultPlugins.map(recording),
    configRaw: {
      ...CONFIG_THAT_REGISTERS_EVERYTHING,
      'data-dir': join(
        scratch,
        'data',
      ),
    },
    logger: createLogger({ level: 'error' }),
  });
  await app.start();

  const plugins = [...recorded.values()];
  const ownerOf = (
    kind: 'commands' | 'queries',
    name: string,
  ): string => plugins.find((plugin) => plugin[kind].includes(name))?.name ?? 'core';

  const reference: Reference = {
    version,
    plugins,
    commands: app.commands.getDefinitions().map((definition) => ({
      name: definition.name,
      plugin: ownerOf(
        'commands',
        definition.name,
      ),
      role: app.commands.getRequiredRole(definition.name),
      ...(definition.description === undefined ? {} : { description: definition.description }),
      schema: jsonSchema(definition.schema),
    })),
    queries: app.queries.describe().map((query) => ({
      name: query.name,
      plugin: ownerOf(
        'queries',
        query.name,
      ),
      role: app.queries.getReadRole(query.name),
      ...(query.description === undefined ? {} : { description: query.description }),
      slices: [...query.slices],
      schema: query.schema as JsonSchema,
    })),
    events: describeEvents({
      entryFiles: [
        resolve(
          servicePackage,
          'src/index.ts',
        ),
        resolve(
          servicePackage,
          'src/wire.ts',
        ),
      ],
      tsconfigFile: resolve(
        here,
        '../tsconfig.node.json',
      ),
    }).map((event) => ({
      ...event,
      plugin: plugins.find(({ name }) => event.name.startsWith(`${name}:`))?.name ?? 'core',
    })),
    separatePlugins: SEPARATE_PLUGINS.map(({
      package: packageName,
      plugin,
    }) => ({
      name: plugin.name,
      package: packageName,
      config: jsonSchema(plugin.configSchema as z.ZodType),
    })),
    config: app.config.describeJsonSchema() as JsonSchema,
    settings: app.settings.describeJsonSchema() as Record<string, JsonSchema>,
  };
  await app.stop('docs reference written');

  await writeFile(
    outPath,
    `${JSON.stringify(
      reference,
      null,
      2,
    )}\n`,
  );
  console.log(`wrote ${reference.plugins.length} plugins, ${reference.commands.length} commands, ${reference.queries.length} queries, ${reference.events.length} events`);
} finally {
  await rm(
    scratch,
    {
      recursive: true,
      force: true,
    },
  );
}
