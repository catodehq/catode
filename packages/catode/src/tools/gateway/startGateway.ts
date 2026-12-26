import type { ToolContext } from '@/cli';
import {
  pluginStartFailures,
  recordPluginStartFailures,
} from '@/core/plugin';
import type { PluginStartFailure } from '@/core/plugin';
import type { App } from '@/createApp';

export type GatewayStart = {
  app: App;
  isStarted: boolean;
};

function report(
  app: App,
  startFailures: readonly PluginStartFailure[],
): void {
  for (const {
    plugin,
    phase,
    message,
  } of startFailures) {
    app.logger.error(
      {
        plugin,
        phase,
        reason: message,
      },
      'plugin left out; the gateway starts without it',
    );
    process.stderr.write(`catode: plugin ${plugin} was left out (${phase}): ${message}\n`);
  }
}

async function record(
  app: App,
  startFailures: readonly PluginStartFailure[],
): Promise<void> {
  try {
    await recordPluginStartFailures(
      app.dataDir,
      startFailures,
    );
  } catch (error) {
    app.logger.warn(
      { error },
      'failed to record the plugins left out of this start',
    );
  }
}

/**
 * Starts the gateway. When the start fails on an optional plugin, a new app is built
 * without that plugin (and the optional plugins that depend on it) and started instead:
 * `createApp` builds every registry from nothing, so nothing the plugin registered remains.
 */
export async function startGateway(ctx: Pick<ToolContext, 'plugins' | 'optionalPlugins' | 'buildApp'>): Promise<GatewayStart> {
  const startFailures: PluginStartFailure[] = [];
  let plugins = ctx.plugins;
  let app = await ctx.buildApp();
  for (;;) {
    const failed = await app.start().then(
      () => undefined,
      (error: unknown) => ({ error }),
    );
    if (failed === undefined) {
      if (startFailures.length === 0) {
        await record(
          app,
          startFailures,
        );
      }
      return {
        app,
        isStarted: true,
      };
    }
    const newFailures = pluginStartFailures({
      failedStart: app.failedStart(),
      error: failed.error,
      plugins,
      optional: ctx.optionalPlugins,
    });
    if (newFailures.length === 0) {
      return {
        app,
        isStarted: false,
      };
    }
    report(
      app,
      newFailures,
    );
    startFailures.push(...newFailures);
    await record(
      app,
      startFailures,
    );
    plugins = plugins.filter((plugin) => !newFailures.some((entry) => entry.plugin === plugin.name));
    app = await ctx.buildApp({
      plugins,
      logger: app.logger,
    });
  }
}
