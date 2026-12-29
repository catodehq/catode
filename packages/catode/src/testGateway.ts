import {
  mkdtemp,
  rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLogger } from '@/core/logger';
import type { Plugin } from '@/core/plugin';
import { createApp } from './createApp';
import type { App } from './createApp';
import { defaultPlugins } from './defaultPlugins';

export type TestGatewayOptions = {
  /** The plugins under test. The bundled plugins they depend on are added. */
  plugins: Plugin[];
  /** The config as a config file holds it: one key per plugin. */
  config?: Record<string, unknown>;
};

export type TestGateway = Omit<App, 'start' | 'stop' | 'failedStart'> & {
  /** Stops every plugin and deletes the data directory. */
  stop: () => Promise<void>;
};

/**
 * Starts the plugins the way the gateway does, in a data directory of its own:
 * every hook runs, in dependency order, and the built-in commands exist.
 */
export async function startTestGateway(options: TestGatewayOptions): Promise<TestGateway> {
  const dataDir = await mkdtemp(join(
    tmpdir(),
    'catode-test-',
  ));
  const removeDataDir = (): Promise<void> => rm(
    dataDir,
    {
      recursive: true,
      force: true,
    },
  );
  const {
    start,
    stop,
    failedStart: _failedStart,
    ...gateway
  } = await createApp({
    plugins: withBundledDependencies(options.plugins),
    configRaw: {
      ...options.config,
      'data-dir': dataDir,
    },
    logger: createLogger({ level: 'silent' }),
  });
  try {
    await start();
  } catch (error) {
    await removeDataDir();
    throw error;
  }
  return {
    ...gateway,
    stop: async () => {
      await stop('test');
      await removeDataDir();
    },
  };
}

function withBundledDependencies(plugins: Plugin[]): Plugin[] {
  const chosen = [...plugins];
  for (const plugin of chosen) {
    for (const name of plugin.dependencies ?? []) {
      const dependency = defaultPlugins.find((bundled) => bundled.name === name);
      if (dependency !== undefined && !chosen.some((other) => other.name === name)) {
        chosen.push(dependency);
      }
    }
  }
  return chosen;
}
