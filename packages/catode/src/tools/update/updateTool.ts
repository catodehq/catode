import { spawn } from 'node:child_process';
import { join } from 'node:path';
import type {
  Tool,
  ToolContext,
} from '@/cli';
import {
  catodeHome,
  HOME_ENV,
} from '@/core/config';
import {
  appPrefix,
  installedAppRoot,
  isInstallation,
  requireInstallation,
} from '@/core/installation';
import {
  findHostRoot,
  formatPluginUpdates,
  HOST_PACKAGE,
  npmPluginSource,
  resolvePluginsDir,
  runNpmIn,
  updateInstalledPlugins,
} from '@/core/installedPlugins';
import type {
  PluginSource,
  PluginUpdate,
} from '@/core/installedPlugins';
import type { Plugin } from '@/core/plugin';
import {
  controlService,
  runningServices,
  serviceHostFor,
  unitName,
} from '@/core/service';
import type { ServiceHost } from '@/core/service';
import {
  createError,
  plainMessage,
} from '@/lib/errors';
import {
  readManifest,
  refreshServiceDependencies,
} from './serviceDependencies';

/** Sub-command an older version runs on the one it just installed. Renaming it strands every installation. */
const FINISH_COMMAND = 'finish';

const readVersion = async (packageRoot: string): Promise<string> => (await readManifest(packageRoot)).version;

export type UpdateOptions = {
  /** `CATODE_HOME`, if set. */
  home: string | undefined;
  /** Package root of the catode that is running. */
  hostRoot: string;
  /** What to install; anything npm accepts. */
  spec: string;
};

/**
 * Replaces the service package of an installer-made installation
 * (`<home>/app`). Refuses anything else: a source checkout or a global npm
 * install is updated the way it was installed, not from here.
 */
export async function updateInstallation(options: UpdateOptions): Promise<{
  home: string;
  from: string;
  to: string;
}> {
  const {
    home,
    hostRoot,
    spec,
  } = options;
  if (home === undefined || !await isInstallation(
    home,
    hostRoot,
  )) {
    throw createError({
      name: 'UpdateUnsupportedError',
      message: `This catode runs from ${hostRoot}, which is not an installation made by the installer `
        + `(${HOME_ENV} is ${home ?? 'not set'}). Update it the way it was installed.`,
      metadata: { hostRoot },
    });
  }
  const from = await readVersion(hostRoot);
  await runNpmIn(
    appPrefix(home),
    [
      'install',
      spec,
      '--save-exact',
      '--omit=dev',
    ],
  );
  return {
    home,
    from,
    to: await readVersion(installedAppRoot(home)),
  };
}

export type FinishOptions = {
  pluginsDir: string;
  /** The composer's own plugins. */
  bundled: readonly Plugin[];
  source: PluginSource;
  /** Brings the packages below the service up to date; resolves with whether any changed. */
  refreshDependencies: () => Promise<boolean>;
  /** The installation's services. */
  serviceHost: ServiceHost;
  /** Whether the service package itself was replaced. */
  serviceReplaced: boolean;
};

export type DependenciesRefresh
  = | { result: 'updated' | 'unchanged' }
    | {
      result: 'failed';
      message: string;
    };

export type FinishResult = {
  plugins: PluginUpdate[];
  /** The packages below the service. */
  dependencies: DependenciesRefresh;
  /** Tools whose service was restarted and is running. */
  restarted: string[];
  /** Tools whose service did not come back up. */
  down: string[];
};

const gatewayFirst = (tools: string[]): string[] => [
  ...tools.filter((tool) => tool === 'gateway'),
  ...tools.filter((tool) => tool !== 'gateway'),
];

/**
 * What follows replacing the service package: installed plugins are brought to
 * their newest version, then the packages below the service, and when anything
 * changed, every service of the installation that is running is restarted. A
 * stopped service stays stopped.
 */
export async function finishUpdate(options: FinishOptions): Promise<FinishResult> {
  const plugins = await updateInstalledPlugins(
    options.pluginsDir,
    {
      source: options.source,
      bundled: options.bundled,
    },
  );
  // After the plugins: npm replaces files this process runs from, and only the restart follows.
  const dependencies = await options.refreshDependencies().then(
    (changed): DependenciesRefresh => ({ result: changed ? 'updated' : 'unchanged' }),
    (error: unknown): DependenciesRefresh => ({
      result: 'failed',
      message: plainMessage(error),
    }),
  );
  const result: FinishResult = {
    plugins,
    dependencies,
    restarted: [],
    down: [],
  };
  const changed = options.serviceReplaced
    || dependencies.result === 'updated'
    || plugins.some((plugin) => plugin.result === 'updated');
  if (!changed) {
    return result;
  }
  const running = await runningServices(options.serviceHost).catch(() => []);
  for (const tool of gatewayFirst(running)) {
    const isUp = await controlService(
      options.serviceHost,
      tool,
      'restart',
    ).catch(() => false);
    (isUp ? result.restarted : result.down).push(tool);
  }
  return result;
}

export const isComplete = (result: FinishResult): boolean => result.down.length === 0
  && result.dependencies.result !== 'failed'
  && !result.plugins.some((plugin) => plugin.result === 'failed');

export function formatFinish(result: FinishResult): string {
  const lines: string[] = [];
  if (result.plugins.length > 0) {
    lines.push(
      'Plugins:',
      ...formatPluginUpdates(result.plugins).map((line) => `  ${line}`),
    );
  }
  if (result.dependencies.result === 'updated') {
    lines.push('Updated the packages the service depends on.');
  }
  if (result.dependencies.result === 'failed') {
    lines.push(`The packages the service depends on were not updated: ${result.dependencies.message}`);
  }
  if (result.restarted.length > 0) {
    lines.push(`Restarted ${result.restarted.map(unitName).join(', ')}.`);
  }
  for (const tool of result.down) {
    lines.push(`${unitName(tool)} is not running after the restart. See: catode ${tool} logs`);
  }
  return lines.join('\n');
}

async function finishAndReport(
  ctx: ToolContext,
  home: string,
  serviceReplaced: boolean,
): Promise<number> {
  const result = await finishUpdate({
    pluginsDir: await resolvePluginsDir(ctx.argv),
    bundled: ctx.plugins,
    source: npmPluginSource,
    refreshDependencies: () => refreshServiceDependencies(
      home,
      runNpmIn,
    ),
    serviceHost: serviceHostFor(home),
    serviceReplaced,
  });
  const report = formatFinish(result);
  if (report !== '') {
    process.stdout.write(`${report}\n`);
  }
  return isComplete(result) ? 0 : 1;
}

// The running process is still the old version; what follows the replacement is the new one's to decide.
function finishWithNewVersion(home: string): Promise<number> {
  return new Promise((done) => {
    spawn(
      process.execPath,
      [
        join(
          installedAppRoot(home),
          'dist',
          'main.js',
        ),
        'update',
        FINISH_COMMAND,
      ],
      { stdio: 'inherit' },
    ).on(
      'exit',
      (code) => {
        done(code ?? 1);
      },
    ).on(
      'error',
      () => {
        done(1);
      },
    );
  });
}

const reportFailure = (error: unknown): number => {
  process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`);
  return 1;
};

export const updateTool: Tool = {
  name: 'update',
  description: 'Update catode and its plugins to the latest version and restart the services. Only works if catode was installed with the installer.',
  builder: (
    yargs,
    ctx,
  ) => yargs
    .option(
      'to',
      {
        type: 'string',
        default: `${HOST_PACKAGE}@latest`,
        describe: 'Version to install, for example @catode/catode@3.1.0. Also accepts a tarball or another npm package specifier.',
      },
    )
    // Not for people: the version just installed is asked to do everything after the replacement.
    .command(
      FINISH_COMMAND,
      false,
      (sub) => sub,
      async () => {
        process.exitCode = await requireInstallation('catode update')
          .then((home) => finishAndReport(
            ctx,
            home,
            true,
          ))
          .catch(reportFailure);
      },
    ),
  async run(
    argv,
    ctx,
  ) {
    try {
      const {
        home,
        from,
        to,
      } = await updateInstallation({
        home: catodeHome(),
        hostRoot: await findHostRoot(),
        spec: String(argv['to']),
      });
      if (from === to) {
        process.stdout.write(`catode ${to} is already installed.\n`);
        return await finishAndReport(
          ctx,
          home,
          false,
        );
      }
      process.stdout.write(`catode ${from} -> ${to}.\n`);
      const code = await finishWithNewVersion(home);
      if (code !== 0) {
        process.stderr.write(`catode ${to} is installed, but the update was not completed. `
          + 'Check `catode plugins list` and restart what is running with `catode <tool> restart`.\n');
      }
      return code;
    } catch (error) {
      return reportFailure(error);
    }
  },
};
