import { hostname } from 'node:os';
import { join } from 'node:path';
import { Authenticator } from '@/core/authn';
import { Authorizer } from '@/core/authz';
import { CommandRegistry } from '@/core/command';
import {
  assertTrustProxyDisjoint,
  Config,
  loadConfigRaw,
} from '@/core/config';
import { Content } from '@/core/content';
import { EventBus } from '@/core/events';
import { createLogger } from '@/core/logger';
import type { Logger } from '@/core/logger';
import { MethodRegistry } from '@/core/method';
import type { PluginMethods } from '@/core/method';
import { PluginManager } from '@/core/plugin';
import type {
  Plugin,
  FailedStart,
} from '@/core/plugin';
import { QueryRegistry } from '@/core/query';
import { Scheduler } from '@/core/scheduler';
import { Settings } from '@/core/settings';
import {
  Store,
  writeFileAtomic,
} from '@/core/storage';
import {
  ensureAppError,
  isAppError,
} from '@/lib/errors';

export type CreateAppOptions = {
  plugins: Plugin[];
  /** CLI args for `loadConfigRaw`. Mutually exclusive with `configRaw`. */
  argv?: string[];
  /** Pre-parsed config object. Bypasses `loadConfigRaw` entirely. */
  configRaw?: unknown;
  /** Bring-your-own logger. Skips `createLogger` (and its `logger.*` config). */
  logger?: Logger;
  /** Forwarded to `PluginManager` — caps per-plugin shutdown step duration. */
  shutdownStepTimeoutMs?: number;
};

export type App = {
  start(): Promise<void>;
  stop(cause: string): Promise<number>;
  /**
   * After `start()` has rejected: what it was doing and the plugins it failed on, the most
   * direct first (the plugin whose hook threw, then the plugin the error names in
   * `metadata.plugin`). Undefined when the failure is not about a plugin.
   */
  failedStart(): FailedStart | undefined;
  bus: EventBus;
  store: Store;
  commands: CommandRegistry;
  queries: QueryRegistry;
  methods: PluginMethods;
  authn: Authenticator;
  authz: Authorizer;
  settings: Settings;
  scheduler: Scheduler;
  logger: Logger;
  config: Config;
  dataDir: string;
  deviceName: string;
  labels: readonly string[];
};

export async function createApp(options: CreateAppOptions): Promise<App> {
  const raw = options.configRaw ?? (await loadConfigRaw({ argv: options.argv ?? [] }));
  const config = new Config({ raw });
  const core = config.core();
  const dataDir = core['data-dir'];
  // Resolved at runtime (not as a Zod default) to keep the build machine's hostname out of config.schema.json.
  const deviceName = core.name ?? hostname();

  const logger = options.logger ?? createLogger({
    level: core.logger.level,
    pretty: core.logger.pretty,
  });

  const bus = new EventBus({
    onError: (
      error,
      event,
    ) => {
      const appError = ensureAppError(
        error,
        {
          name: 'EventHandlerError',
          metadata: { event },
        },
      );
      logger.error(
        {
          error: appError,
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

  const content = new Content();

  const manager = new PluginManager(
    {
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
      deviceName,
      labels: core.labels,
    },
    options.shutdownStepTimeoutMs === undefined
      ? undefined
      : { shutdownStepTimeoutMs: options.shutdownStepTimeoutMs },
  );

  for (const plugin of options.plugins) {
    manager.register(plugin);
  }

  let stopped = false;
  const stop = async (cause: string): Promise<number> => {
    if (stopped) {
      return 0;
    }
    stopped = true;
    logger.info(
      { cause },
      'shutting down',
    );
    let exitCode = 0;
    try {
      await manager.stopAll();
    } catch (error) {
      logger.error(
        { error },
        'plugins failed to stop cleanly',
      );
      exitCode = 1;
    }
    scheduler.stop();
    try {
      await store.flush();
    } catch (error) {
      logger.error(
        { error },
        'state flush failed',
      );
      exitCode = 1;
    }
    return exitCode;
  };

  const writeRuntimeSchemas = async (): Promise<void> => {
    try {
      const configSchemaJson = `${JSON.stringify(
        config.describeJsonSchema(),
        null,
        2,
      )}\n`;
      const settingsSchemaJson = `${JSON.stringify(
        settings.describeJsonSchema(),
        null,
        2,
      )}\n`;
      await Promise.all([
        writeFileAtomic(
          join(
            dataDir,
            'config.schema.json',
          ),
          configSchemaJson,
        ),
        writeFileAtomic(
          join(
            dataDir,
            'settings.schema.json',
          ),
          settingsSchemaJson,
        ),
      ]);
      logger.debug(
        { dataDir },
        'wrote runtime config + settings schemas',
      );
    } catch (error) {
      logger.warn(
        { error },
        'failed to write runtime schemas',
      );
    }
  };

  let failedStart: FailedStart | undefined;
  const start = async (): Promise<void> => {
    let isConfigChecked = false;
    try {
      config.finalize(logger);
      assertTrustProxyDisjoint(config);
      isConfigChecked = true;
      await manager.setupAll();
      await store.rehydrate();
      scheduler.rehydrate();
      await manager.startAll();
      // After startAll — settings schemas registered in onStart (post-rehydrate) are captured here.
      await writeRuntimeSchemas();
    } catch (error) {
      failedStart = withPluginNamedBy(
        error,
        isConfigChecked
          ? manager.failedStart()
          : {
              phase: 'config',
              plugins: [],
            },
      );
      logger.error(
        { error },
        'start failed; running cleanups',
      );
      await stop('start-failure');
      throw error;
    }
    logger.info(
      { dataDir },
      'catode started',
    );
  };

  return {
    start,
    stop,
    failedStart: () => failedStart,
    bus,
    store,
    commands,
    queries,
    methods: methods.byPlugin,
    authn,
    authz,
    settings,
    scheduler,
    logger,
    config,
    dataDir,
    deviceName,
    labels: core.labels,
  };
}

function withPluginNamedBy(
  error: unknown,
  failure: FailedStart | undefined,
): FailedStart | undefined {
  const named = isAppError(error) ? error.metadata?.['plugin'] : undefined;
  const plugins = [
    ...new Set([
      ...(failure?.plugins ?? []),
      ...(typeof named === 'string' ? [named] : []),
    ]),
  ];
  return failure === undefined || plugins.length === 0
    ? undefined
    : {
        phase: failure.phase,
        plugins,
      };
}
