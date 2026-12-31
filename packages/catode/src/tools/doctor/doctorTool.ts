import {
  access,
  constants,
  mkdir,
  readdir,
} from 'node:fs/promises';
import type {
  Tool,
  ToolContext,
} from '@/cli';
import { exitAfter } from '@/cli/exitAfter';
import { assertTrustProxyDisjoint } from '@/core/config';
import { currentInstallation } from '@/core/installation';
import {
  inspectInstalledPlugins,
  pluginsDirFor,
} from '@/core/installedPlugins';
import type { InstalledPlugin } from '@/core/installedPlugins';
import { createLogger } from '@/core/logger';
import {
  describeStartFailure,
  readPluginStartFailures,
} from '@/core/plugin';
import {
  installedServices,
  isLingering,
  lingerCommand,
  serviceHostFor,
  unitName,
} from '@/core/service';
import type { ServiceHost } from '@/core/service';
import { countOf } from '@/core/utils';
import type { App } from '@/createApp';
import { isAppError } from '@/lib/errors';
import {
  accountNpmrcPath,
  npmSettingsChecks,
} from './npmSettings';
import { runPluginChecks } from './pluginChecks';

const silentLogger = createLogger({ level: 'silent' });

export type DoctorStatus = 'pass' | 'fail' | 'warn' | 'info';

export type DoctorCheck = {
  /** Stable identifier (e.g. `'core-config'`, `'plugin:channels'`, `'check:mqtt:tls-files'`). Tests assert on this. */
  name: string;
  status: DoctorStatus;
  message: string;
  /** Set on the result of a plugin's check: which plugin, and the check's name there. */
  pluginCheck?: {
    plugin: string;
    check: string;
  };
};

export type DoctorResult = {
  checks: DoctorCheck[];
  exitCode: number;
};

export type DoctorOptions = {
  /** Where to look for installed services. Defaults to this installation; `null` skips the checks of an installation. */
  serviceHost?: ServiceHost | null;
  /** The npm settings file of the account, which an installation does not read. Defaults to `~/.npmrc`. */
  accountNpmrc?: string;
};

async function installationServiceHost(): Promise<ServiceHost | null> {
  const home = await currentInstallation();
  return home === undefined ? null : serviceHostFor(home);
}

async function serviceChecks(
  host: ServiceHost,
  ctx: ToolContext,
): Promise<DoctorCheck[]> {
  const installed = await installedServices(host);
  const serviceTools = new Set(ctx.tools.filter((tool) => tool.service !== undefined).map((tool) => tool.name));
  const checks: DoctorCheck[] = installed
    .filter((tool) => !serviceTools.has(tool))
    .map((tool) => ({
      name: `service:${tool}`,
      status: 'warn',
      message: `${unitName(tool)} is installed, but this catode has no '${tool}' tool to run `
        + '(its plugin is missing or does not load). Reinstall the plugin, or remove the service: '
        + `systemctl --user disable --now ${unitName(tool)}`,
    }));
  if (installed.length > 0 && !await isLingering(host)) {
    checks.push({
      name: 'service:lingering',
      status: 'warn',
      message: `Services are installed but lingering is off for ${host.user}: they only run while `
        + `${host.user} is logged in. Turn it on with: ${lingerCommand(host)}`,
    });
  }
  return checks;
}

export async function runDoctor(
  ctx: ToolContext,
  options: DoctorOptions = {},
): Promise<DoctorResult> {
  const checks: DoctorCheck[] = [];
  let exitCode = 0;

  let app: App;
  try {
    app = await ctx.buildApp({ logger: silentLogger });
    checks.push({
      name: 'core-config',
      status: 'pass',
      message: 'Core config valid',
    });
  } catch (error) {
    checks.push({
      name: 'core-config',
      status: 'fail',
      message: formatError(error),
    });
    return {
      checks,
      exitCode: 1,
    };
  }

  let configValid = false;
  try {
    app.config.finalize(app.logger);
    configValid = true;
    checks.push({
      name: 'plugin-config',
      status: 'pass',
      message: `Plugin config slices valid (${String(ctx.plugins.length)} plugins)`,
    });
    checks.push(...app.config.unknownOptions().map((option): DoctorCheck => ({
      name: `config-option:${option}`,
      status: 'warn',
      message: `Unknown option '${option}' in the config: neither catode nor a loaded plugin reads it, so it has `
        + 'no effect',
    })));
  } catch (error) {
    checks.push({
      name: 'plugin-config',
      status: 'fail',
      message: formatError(error),
    });
    exitCode = 1;
  }

  if (configValid) {
    const authEnabled
      = (app.config.getPluginValue('auth') as { enabled?: boolean } | undefined)?.enabled === true;
    if (!authEnabled) {
      for (const transport of [
        'rest-api',
        'renderer-bridge',
      ]) {
        const cfg = app.config.getPluginValue(transport) as
          | { host?: string;
            enabled?: boolean; }
            | undefined;
        if (cfg === undefined || cfg.enabled === false || cfg.host === undefined) {
          continue;
        }
        if (!isLoopbackHost(cfg.host)) {
          checks.push({
            name: `security:${transport}`,
            status: 'warn',
            message:
              `${transport} is bound to ${cfg.host} with auth disabled — reachable and `
              + 'unauthenticated on that interface. Set auth.enabled: true, or bind host to loopback.',
          });
        }
      }
    }

    try {
      assertTrustProxyDisjoint(app.config);
    } catch (error) {
      checks.push({
        name: 'security:trust-proxy',
        status: 'fail',
        message: formatError(error),
      });
      exitCode = 1;
    }
  }

  try {
    await mkdir(
      app.dataDir,
      { recursive: true },
    );
    await access(
      app.dataDir,
      constants.W_OK,
    );
    const entries = await readdir(app.dataDir);
    const known = entries
      .filter((entry) => entry === 'state' || entry === 'screenshots' || entry.endsWith('.schema.json'))
      .sort();
    const layout = known.length > 0 ? ` (contents: ${known.join(', ')})` : '';
    checks.push({
      name: 'data-dir',
      status: 'pass',
      message: `dataDir writable: ${app.dataDir}${layout}`,
    });
  } catch (error) {
    checks.push({
      name: 'data-dir',
      status: 'fail',
      message: `dataDir not writable: ${app.dataDir} — ${formatError(error)}`,
    });
    exitCode = 1;
  }

  let installed: InstalledPlugin[] = [];
  try {
    installed = await inspectInstalledPlugins(
      pluginsDirFor(app.config.core()),
      ctx.plugins,
    );
    for (const entry of installed) {
      if (entry.error !== undefined) {
        checks.push({
          name: `installed:${entry.packageName}`,
          status: 'warn',
          message: `Installed plugin ${entry.packageName} is enabled but does not load: ${entry.error}`,
        });
      }
    }
  } catch (error) {
    checks.push({
      name: 'installed-plugins',
      status: 'warn',
      message: `Installed plugins could not be inspected: ${formatError(error)}`,
    });
  }

  for (const entry of await readPluginStartFailures(app.dataDir)) {
    if (ctx.plugins.some((plugin) => plugin.name === entry.plugin)) {
      const packageName = installed.find((item) => item.plugin?.name === entry.plugin)?.packageName;
      checks.push({
        name: `start-failure:${entry.plugin}`,
        status: 'warn',
        message: `Plugin '${entry.plugin}'${packageName === undefined ? '' : ` (installed package ${packageName})`} was ${describeStartFailure(entry)}`,
      });
    }
  }

  try {
    const host = options.serviceHost === undefined ? await installationServiceHost() : options.serviceHost;
    if (host !== null) {
      checks.push(...await npmSettingsChecks(
        host.home,
        options.accountNpmrc ?? accountNpmrcPath(),
      ));
      checks.push(...await serviceChecks(
        host,
        ctx,
      ));
    }
  } catch (error) {
    checks.push({
      name: 'services',
      status: 'warn',
      message: `Installed services could not be inspected: ${formatError(error)}`,
    });
  }

  if (configValid) {
    const pluginChecks = await runPluginChecks(
      ctx.plugins,
      app,
    );
    if (pluginChecks.some((check) => check.status === 'fail')) {
      exitCode = 1;
    }
    checks.push(...pluginChecks);
  }

  for (const plugin of ctx.plugins) {
    const features: string[] = [];
    if (plugin.configSchema !== undefined) {
      features.push('config');
    }
    if (plugin.tools !== undefined && plugin.tools.length > 0) {
      features.push(countOf(
        plugin.tools.length,
        'tool',
      ));
    }
    if (plugin.checks !== undefined && plugin.checks.length > 0) {
      features.push(countOf(
        plugin.checks.length,
        'check',
      ));
    }
    checks.push({
      name: `plugin:${plugin.name}`,
      status: 'info',
      message: features.length > 0 ? features.join(', ') : '—',
    });
  }

  return {
    checks,
    exitCode,
  };
}

const PLUGIN_PREFIX = 'plugin:';

export function formatDoctor(result: DoctorResult): string {
  const pluginCheckRows = result.checks.flatMap((check) => (check.pluginCheck === undefined
    ? []
    : [
        {
          status: check.status,
          cells: [
            check.pluginCheck.plugin,
            check.pluginCheck.check,
            check.message,
          ],
        },
      ]));
  const plugins = result.checks.filter((check) => check.name.startsWith(PLUGIN_PREFIX));
  const lines = result.checks
    .filter((check) => check.pluginCheck === undefined && !check.name.startsWith(PLUGIN_PREFIX))
    .map((check) => `${glyph(check.status)} ${check.message}`);

  if (pluginCheckRows.length > 0) {
    lines.push(
      '',
      `Plugin checks (${String(pluginCheckRows.length)}):`,
      ...table(pluginCheckRows),
    );
  }

  if (plugins.length > 0) {
    lines.push(
      '',
      `Registered plugins (${String(plugins.length)}):`,
      ...table(plugins.map((check) => ({
        status: check.status,
        cells: [
          check.name.slice(PLUGIN_PREFIX.length),
          check.message,
        ],
      }))),
    );
  }

  return lines.join('\n');
}

type Row = {
  status: DoctorStatus;
  cells: string[];
};

function table(rows: Row[]): string[] {
  const widths = rows.reduce<number[]>(
    (
      max,
      { cells },
    ) => cells.map((
      cell,
      column,
    ) => Math.max(
      max[column] ?? 0,
      cell.length,
    )),
    [],
  );
  return rows.map(({
    status,
    cells,
  }) => {
    const padded = cells.map((
      cell,
      column,
    ) => (column < cells.length - 1 ? cell.padEnd(widths[column] ?? 0) : cell));
    return `  ${glyph(status)} ${padded.join('  ')}`.trimEnd();
  });
}

function glyph(status: DoctorStatus): string {
  switch (status) {
    case 'pass':
      return '✓';
    case 'fail':
      return '✖';
    case 'warn':
      return '⚠';
    case 'info':
      return '·';
  }
}

function isLoopbackHost(host: string): boolean {
  return host === '127.0.0.1'
    || host === '::1'
    || host === '::ffff:127.0.0.1'
    || host === 'localhost';
}

function formatError(error: unknown): string {
  if (isAppError(error)) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export const doctorTool: Tool = {
  name: 'doctor',
  description: 'Check the configuration, the plugins and the environment',
  async run(
    _argv,
    ctx,
  ) {
    const result = await runDoctor(ctx);
    process.stdout.write(`${formatDoctor(result)}\n`);
    // A plugin check may leave a socket or a timer open; the report is printed, so nothing is left to wait for.
    exitAfter(
      0,
      () => undefined,
    );
    return result.exitCode;
  },
};
