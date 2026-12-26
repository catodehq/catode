import type { ZodType } from 'zod';
import type { Config } from '@/core/config';
import type { Content } from '@/core/content';
import type { QueryRegistry } from '@/core/query';
import type { Settings } from '@/core/settings';
import {
  createError,
  ensureAppError,
} from '@/lib/errors';
import {
  isValidPluginName,
  PLUGIN_NAME_RULE,
} from './pluginName';
import type {
  CleanupFunction,
  Plugin,
  PluginContext,
} from './types';

export type ManagerContext = Omit<PluginContext, 'pluginName' | 'onCleanup' | 'settings' | 'content' | 'queries' | 'config' | 'plugins' | 'createError'> & {
  settings: Settings;
  queries: QueryRegistry;
  content: Content;
  config: Config;
};

export type PluginManagerOptions = {
  shutdownStepTimeoutMs?: number;
};

export const START_PHASES = [
  'config',
  'dependency',
  'onRegister',
  'onStart',
] as const;

export type StartPhase = typeof START_PHASES[number];

/**
 * What a failed start was doing, and the plugins the manager knows it failed on: the owner
 * of the hook that threw, or the members of a dependency cycle. Any other error names its
 * plugin itself, in `metadata.plugin`.
 */
export type StartFailure = {
  phase: StartPhase;
  plugins: string[];
};

const DEFAULT_SHUTDOWN_STEP_TIMEOUT_MS = 5000;

export class PluginManager {
  private readonly plugins: Plugin[] = [];
  private readonly started = new Set<Plugin>();
  private readonly cleanups = new Map<string, CleanupFunction[]>();
  private readonly shutdownStepTimeoutMs: number;
  private setupDone = false;
  private failure: StartFailure | undefined;

  constructor(
    private readonly context: ManagerContext,
    options: PluginManagerOptions = {},
  ) {
    this.shutdownStepTimeoutMs = options.shutdownStepTimeoutMs ?? DEFAULT_SHUTDOWN_STEP_TIMEOUT_MS;
  }

  register<S>(plugin: Plugin<S>): void {
    if (!isValidPluginName(plugin.name)) {
      throw createError({
        name: 'PluginNameInvalidError',
        component: 'plugin',
        message: `Plugin name '${plugin.name}' is invalid: ${PLUGIN_NAME_RULE}`,
        metadata: { plugin: plugin.name },
      });
    }
    if (this.plugins.some((existing) => existing.name === plugin.name)) {
      throw createError({
        name: 'PluginAlreadyRegisteredError',
        component: 'plugin',
        message: `Plugin '${plugin.name}' already registered`,
        metadata: { plugin: plugin.name },
      });
    }
    if (plugin.configSchema !== undefined) {
      this.context.config.registerPluginSchema(
        plugin.name,
        plugin.configSchema as ZodType<unknown>,
      );
    }
    this.plugins.push(plugin as Plugin);
  }

  /** After `setupAll` or `startAll` has thrown: the hook or dependency check that failed. */
  startFailure(): StartFailure | undefined {
    return this.failure;
  }

  async setupAll(): Promise<void> {
    if (this.setupDone) {
      return;
    }
    this.sortPluginsByDependencies();
    for (const plugin of this.plugins) {
      try {
        await plugin.onRegister?.(this.contextFor(plugin));
      } catch (error) {
        this.failure = {
          phase: 'onRegister',
          plugins: [plugin.name],
        };
        throw ensureAppError(
          error,
          {
            name: 'PluginRegisterFailedError',
            component: `plugin:${plugin.name}`,
            metadata: {
              plugin: plugin.name,
              phase: 'onRegister',
            },
          },
        );
      }
    }
    this.context.content.seal();
    try {
      this.context.queries.assertSlices();
    } catch (error) {
      this.failure = {
        phase: 'onRegister',
        plugins: [],
      };
      throw error;
    }
    this.setupDone = true;
  }

  private sortPluginsByDependencies(): void {
    const byName = new Map<string, Plugin>(this.plugins.map((plugin) => [
      plugin.name,
      plugin,
    ]));
    const sorted: Plugin[] = [];
    const visited = new Set<string>();
    const visiting = new Set<string>();

    const visit = (
      plugin: Plugin,
      path: string[],
    ): void => {
      if (visited.has(plugin.name)) {
        return;
      }
      if (visiting.has(plugin.name)) {
        const cycleStart = path.indexOf(plugin.name);
        const cycle = [
          ...path.slice(cycleStart),
          plugin.name,
        ];
        this.failure = {
          phase: 'dependency',
          plugins: path.slice(cycleStart),
        };
        throw createError({
          name: 'PluginDependencyCycleError',
          component: 'plugin',
          message: `Cyclic plugin dependency: ${cycle.join(' → ')}`,
          metadata: { cycle },
        });
      }
      visiting.add(plugin.name);
      for (const dep of plugin.dependencies ?? []) {
        const depPlugin = byName.get(dep);
        if (depPlugin === undefined) {
          this.failure = {
            phase: 'dependency',
            plugins: [],
          };
          throw createError({
            name: 'PluginDependencyMissingError',
            component: 'plugin',
            message: `Plugin '${plugin.name}' depends on '${dep}', which is not registered`,
            metadata: {
              plugin: plugin.name,
              missing: dep,
            },
          });
        }
        visit(
          depPlugin,
          [
            ...path,
            plugin.name,
          ],
        );
      }
      visiting.delete(plugin.name);
      visited.add(plugin.name);
      sorted.push(plugin);
    };

    for (const plugin of this.plugins) {
      visit(
        plugin,
        [],
      );
    }

    this.plugins.splice(
      0,
      this.plugins.length,
      ...sorted,
    );
  }

  async startAll(): Promise<void> {
    await this.setupAll();
    for (const plugin of this.plugins) {
      // Marked before awaiting: a plugin whose onStart threw still gets its onStop.
      this.started.add(plugin);
      try {
        await plugin.onStart?.(this.contextFor(plugin));
      } catch (error) {
        this.failure = {
          phase: 'onStart',
          plugins: [plugin.name],
        };
        throw ensureAppError(
          error,
          {
            name: 'PluginStartFailedError',
            component: `plugin:${plugin.name}`,
            metadata: {
              plugin: plugin.name,
              phase: 'onStart',
            },
          },
        );
      }
    }
  }

  async stopAll(): Promise<void> {
    for (const plugin of [...this.plugins].reverse()) {
      await this.runCleanups(plugin);
      const onStop = plugin.onStop;
      if (onStop && this.started.has(plugin)) {
        await this.runShutdownStep(
          () => onStop(this.contextFor(plugin)),
          plugin.name,
          'onStop',
        );
      }
      this.cleanups.delete(plugin.name);
    }
    this.started.clear();
  }

  private async runCleanups(plugin: Plugin): Promise<void> {
    const queue = this.cleanups.get(plugin.name);
    if (!queue) {
      return;
    }
    while (queue.length > 0) {
      const cleanup = queue.pop()!;
      await this.runShutdownStep(
        cleanup,
        plugin.name,
        'cleanup',
      );
    }
  }

  private async runShutdownStep(
    fn: () => Promise<void> | void,
    pluginName: string,
    label: string,
  ): Promise<void> {
    try {
      await runWithTimeout(
        fn,
        this.shutdownStepTimeoutMs,
      );
    } catch (error) {
      const appError = ensureAppError(
        error,
        {
          name: label === 'onStop' ? 'PluginStopFailedError' : 'PluginCleanupFailedError',
          component: `plugin:${pluginName}`,
          metadata: {
            plugin: pluginName,
            phase: label,
          },
        },
      );
      this.context.logger.error(
        {
          plugin: pluginName,
          error: appError,
        },
        `plugin ${label} ${isTimeoutError(error) ? 'timed out' : 'threw'}`,
      );
    }
  }

  private contextFor(plugin: Plugin): PluginContext {
    let queue = this.cleanups.get(plugin.name);
    if (!queue) {
      queue = [];
      this.cleanups.set(
        plugin.name,
        queue,
      );
    }
    const captured = queue;
    return {
      ...this.context,
      pluginName: plugin.name,
      plugins: this.plugins,
      logger: this.context.logger.child({ plugin: plugin.name }),
      settings: this.context.settings.forPlugin(plugin.name),
      queries: this.context.queries.forPlugin(plugin.name),
      content: this.context.content.forPlugin(plugin.name),
      config: this.context.config.getPluginValue(plugin.name),
      createError: (spec) => createError({
        ...spec,
        component: `plugin:${plugin.name}`,
      }),
      onCleanup: (fn) => {
        captured.push(fn);
      },
    };
  }
}

class TimeoutError extends Error {
  readonly isTimeout = true;
  constructor(ms: number) {
    super(`Timed out after ${ms}ms`);
    this.name = 'TimeoutError';
  }
}

function isTimeoutError(error: unknown): error is TimeoutError {
  return error instanceof TimeoutError;
}

async function runWithTimeout(
  fn: () => Promise<void> | void,
  ms: number,
): Promise<void> {
  // Promise.resolve().then(fn) ensures synchronous throws are captured as rejections.
  const work = Promise.resolve().then(fn);
  // Prevent unhandled rejection if the timeout wins the race.
  work.catch(() => undefined);

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((
    _,
    reject,
  ) => {
    timer = setTimeout(
      () => reject(new TimeoutError(ms)),
      ms,
    );
  });

  try {
    await Promise.race([
      work,
      timeout,
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
