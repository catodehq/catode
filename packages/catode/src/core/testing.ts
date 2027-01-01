import {
  mkdtemp,
  rm,
} from 'node:fs/promises';
import {
  hostname,
  tmpdir,
} from 'node:os';
import { join } from 'node:path';
import type { ZodType } from 'zod';
import { Authenticator } from '@/core/authn';
import { Authorizer } from '@/core/authz';
import { CommandRegistry } from '@/core/command';
import { Config } from '@/core/config';
import { Content } from '@/core/content';
import { EventBus } from '@/core/events';
import { createLogger } from '@/core/logger';
import type { Logger } from '@/core/logger';
import { MethodRegistry } from '@/core/method';
import type { PluginMethods } from '@/core/method';
import type {
  ManagerContext,
  Plugin,
  PluginContext,
} from '@/core/plugin';
import { bindPluginRoutes } from '@/core/plugin/pluginRoutes';
import { QueryRegistry } from '@/core/query';
import { Scheduler } from '@/core/scheduler';
import { Settings } from '@/core/settings';
import { Store } from '@/core/storage';
import { createError } from '@/lib/errors';

export type TestHarness = {
  dataDir: string;
  bus: EventBus;
  store: Store;
  commands: CommandRegistry;
  queries: QueryRegistry;
  methods: PluginMethods;
  authn: Authenticator;
  authz: Authorizer;
  logger: Logger;
  settings: Settings;
  scheduler: Scheduler;
  config: Config;
  managerContext: ManagerContext;
  pluginContextFor: <S = unknown>(plugin: string) => PluginContext<S>;
  cleanup: () => Promise<void>;
};

export type TestHarnessOptions = {
  /** Prefix for the temp data directory. Diagnostic only. */
  prefix?: string;
  /** Reuse an existing data directory (e.g. to simulate a restart + rehydrate). */
  dataDir?: string;
  /** Pre-parsed config; injected without file/CLI parsing. */
  configRaw?: Record<string, unknown>;
  /** Device name for `context.deviceName`; defaults to `os.hostname()`. */
  deviceName?: string;
  /**
   * Pre-registers each plugin's `configSchema` and calls `config.finalize`,
   * so `pluginContextFor` returns a context with validated `config`.
   */
  plugins?: Plugin[];
};

const quiesceByDataDir = new Map<string, (() => Promise<void>)[]>();

/**
 * Stops every harness created on `dataDir` (timers cancelled, snapshot writes
 * finished), then deletes it. Deleting it while a write is still under way
 * fails with ENOTEMPTY.
 */
export async function removeTestDataDir(dataDir: string): Promise<void> {
  const quiesce = quiesceByDataDir.get(dataDir) ?? [];
  quiesceByDataDir.delete(dataDir);
  await Promise.allSettled(quiesce.map((stop) => stop()));
  await rm(
    dataDir,
    {
      recursive: true,
      force: true,
    },
  );
}

export async function createTestHarness(options: TestHarnessOptions = {}): Promise<TestHarness> {
  const dataDir
    = options.dataDir ?? (await mkdtemp(join(
      tmpdir(),
      options.prefix ?? 'catode-test-',
    )));
  const logger = createLogger({ level: 'silent' });
  const bus = new EventBus({
    onError: (
      error,
      event,
    ) => {
      logger.error(
        {
          error,
          event,
        },
        'event handler threw',
      );
    },
  });
  const store = new Store(
    bus,
    dataDir,
    { logger },
  );
  const commands = new CommandRegistry();
  const queries = new QueryRegistry({ store });
  const methods = new MethodRegistry();
  const authn = new Authenticator();
  const authz = new Authorizer({
    commandRole: (name) => commands.getRequiredRole(name),
    queryRole: (name) => queries.getReadRole(name),
  });
  authz.registerReadRole(
    'settings',
    'admin',
  );
  const settings = new Settings({
    bus,
    store,
    logger,
  });
  settings.registerCommands(commands);
  const scheduler = new Scheduler({
    bus,
    store,
    commands,
    logger,
  });
  scheduler.registerCommands(commands);
  quiesceByDataDir.set(
    dataDir,
    [
      ...quiesceByDataDir.get(dataDir) ?? [],
      async () => {
        scheduler.stop();
        await store.flush();
      },
    ],
  );
  const content = new Content();
  const config = new Config({ raw: options.configRaw ?? {} });
  if (options.plugins !== undefined) {
    for (const plugin of options.plugins) {
      methods.reserve(plugin.name);
      if (plugin.configSchema !== undefined) {
        config.registerPluginSchema(
          plugin.name,
          plugin.configSchema as ZodType<unknown>,
        );
      }
    }
    config.finalize(logger);
  }
  const managerContext: ManagerContext = {
    bus,
    store,
    logger,
    config,
    commands,
    queries,
    methods,
    authn,
    authz,
    settings,
    scheduler,
    content,
    dataDir,
    deviceName: options.deviceName ?? hostname(),
    labels: config.core().labels,
  };
  const pluginContextFor = <S = unknown>(plugin: string): PluginContext<S> => ({
    ...managerContext,
    pluginName: plugin,
    plugins: options.plugins ?? [],
    pluginRoutes: bindPluginRoutes(
      options.plugins ?? [],
      (owner) => pluginContextFor(owner.name),
    ),
    logger: logger.child({ plugin }),
    settings: settings.forPlugin(plugin),
    queries: queries.forPlugin(plugin),
    content: content.forPlugin(plugin),
    scheduler: scheduler.forPlugin(plugin),
    methods: methods.byPlugin,
    provideMethods: (provided) => {
      methods.provide(
        plugin,
        provided,
      );
    },
    config: config.getPluginValue(plugin) as S,
    createError: (spec) => createError({
      ...spec,
      component: `plugin:${plugin}`,
    }),
    onCleanup: () => undefined,
  });
  return {
    dataDir,
    bus,
    store,
    commands,
    queries,
    methods: methods.byPlugin,
    authn,
    authz,
    logger,
    settings,
    scheduler,
    config,
    managerContext,
    pluginContextFor,
    cleanup: () => removeTestDataDir(dataDir),
  };
}
