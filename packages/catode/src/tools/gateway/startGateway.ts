import type { ToolContext } from '@/cli';
import {
  pluginsToLeaveOut,
  writeLeftOutPlugins,
} from '@/core/plugin';
import type { LeftOutPlugin } from '@/core/plugin';
import type { App } from '@/createApp';

export type GatewayStart = {
  app: App;
  isStarted: boolean;
  leftOut: LeftOutPlugin[];
};

function report(
  app: App,
  leftOut: readonly LeftOutPlugin[],
  error: unknown,
): void {
  for (const [
    index,
    {
      plugin,
      phase,
      message,
    },
  ] of leftOut.entries()) {
    app.logger.error(
      {
        plugin,
        phase,
        reason: message,
        ...(index === 0 ? { error } : {}),
      },
      'plugin left out; the gateway starts without it',
    );
    process.stderr.write(`catode: plugin ${plugin} was left out (${phase}): ${message}\n`);
  }
}

async function record(
  app: App,
  leftOut: readonly LeftOutPlugin[],
): Promise<void> {
  try {
    await writeLeftOutPlugins(
      app.dataDir,
      leftOut,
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
  const leftOut: LeftOutPlugin[] = [];
  let plugins = ctx.plugins;
  let app = await ctx.buildApp();
  for (;;) {
    const failed = await app.start().then(
      () => undefined,
      (error: unknown) => ({ error }),
    );
    if (failed === undefined) {
      if (leftOut.length === 0) {
        await record(
          app,
          leftOut,
        );
      }
      return {
        app,
        isStarted: true,
        leftOut,
      };
    }
    const dropped = pluginsToLeaveOut({
      failure: app.startFailure(),
      error: failed.error,
      plugins,
      optional: ctx.optionalPlugins,
    });
    if (dropped.length === 0) {
      app.logger.error(
        { error: failed.error },
        'catode failed to start',
      );
      return {
        app,
        isStarted: false,
        leftOut,
      };
    }
    report(
      app,
      dropped,
      failed.error,
    );
    leftOut.push(...dropped);
    await record(
      app,
      leftOut,
    );
    plugins = plugins.filter((plugin) => !dropped.some((entry) => entry.plugin === plugin.name));
    app = await ctx.buildApp({
      plugins,
      logger: app.logger,
    });
  }
}
