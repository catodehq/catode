import {
  readdir,
  readFile,
  rm,
} from 'node:fs/promises';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { writeFileAtomic } from '@/core/storage';
import { createError } from '@/lib/errors';
import { hostSystemd } from './systemd';
import type {
  ProgramResult,
  Systemd,
} from './systemd';
import {
  renderUnit,
  toolOfUnit,
  unitBelongsTo,
  unitName,
  userUnitDir,
} from './unit';

export type ServiceHost = {
  /** The installation (`CATODE_HOME`) whose services are managed. */
  home: string;
  unitDir: string;
  user: string;
  systemd: Systemd;
  /** How long a started service must stay up before it is reported as running. */
  settleMs: number;
};

export const serviceHostFor = (home: string): ServiceHost => ({
  home,
  unitDir: userUnitDir(),
  user: userInfo().username,
  systemd: hostSystemd,
  settleMs: 2000,
});

export type ServiceDefinition = {
  tool: string;
  description: string;
};

export type ServiceState = {
  unit: string;
  unitPath: string;
  installed: boolean;
  enabled: boolean;
  running: boolean;
  /** systemd's own words, e.g. `active (running)` or `activating (auto-restart)`. */
  state: string;
  since?: string;
  pid?: number;
  restarts: number;
  lingering: boolean;
};

export type InstallOutcome = {
  unitPath: string;
  running: boolean;
  lingering: boolean;
};

const TOOL_NAME = /^[a-z0-9][a-z0-9-]*$/;

function unitPathOf(
  host: ServiceHost,
  tool: string,
): string {
  if (!TOOL_NAME.test(tool)) {
    throw createError({
      name: 'ServiceNameInvalidError',
      message: `'${tool}' cannot be used as a service name`,
      metadata: { tool },
    });
  }
  return join(
    host.unitDir,
    unitName(tool),
  );
}

async function readUnit(path: string): Promise<string | undefined> {
  try {
    return await readFile(
      path,
      'utf8',
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
}

const describeFailure = (result: ProgramResult): string => result.stderr.trim() || `exit code ${String(result.code)}`;

async function systemctl(
  host: ServiceHost,
  args: string[],
): Promise<void> {
  const result = await host.systemd.systemctl(args);
  if (result.code !== 0) {
    throw createError({
      name: 'ServiceCommandFailedError',
      message: `systemctl --user ${args.join(' ')} failed: ${describeFailure(result)}`,
      metadata: { args },
    });
  }
}

async function ownUnit(
  host: ServiceHost,
  tool: string,
): Promise<{
  path: string;
  installed: boolean;
}> {
  const path = unitPathOf(
    host,
    tool,
  );
  const text = await readUnit(path);
  if (text !== undefined && !unitBelongsTo(
    text,
    host.home,
  )) {
    throw createError({
      name: 'ServiceUnitForeignError',
      message: `${path} was not written by the catode installation in ${host.home}. `
        + `Uninstall it from the installation it belongs to, or delete the file.`,
      metadata: { path },
    });
  }
  return {
    path,
    installed: text !== undefined,
  };
}

async function installedUnit(
  host: ServiceHost,
  tool: string,
): Promise<string> {
  const {
    path,
    installed,
  } = await ownUnit(
    host,
    tool,
  );
  if (!installed) {
    throw createError({
      name: 'ServiceNotInstalledError',
      message: `${unitName(tool)} is not installed. Run: catode ${tool} install`,
      metadata: { tool },
    });
  }
  return path;
}

async function isRunning(
  host: ServiceHost,
  tool: string,
): Promise<boolean> {
  return (await host.systemd.systemctl([
    'is-active',
    '--quiet',
    unitName(tool),
  ])).code === 0;
}

async function staysUp(
  host: ServiceHost,
  tool: string,
): Promise<boolean> {
  await new Promise((elapsed) => {
    setTimeout(
      elapsed,
      host.settleMs,
    );
  });
  return isRunning(
    host,
    tool,
  );
}

/** Whether the user's services run without a login. Turning it on is the administrator's call, never done here. */
export async function isLingering(host: ServiceHost): Promise<boolean> {
  const result = await host.systemd.loginctl([
    'show-user',
    host.user,
    '--property=Linger',
    '--value',
  ]);
  return result.code === 0 && result.stdout.trim() === 'yes';
}

export const lingerCommand = (host: ServiceHost): string => `sudo loginctl enable-linger ${host.user}`;

/** Writes the unit, enables it for boot and (re)starts it. Safe to repeat: that is how a unit is updated. */
export async function installService(
  host: ServiceHost,
  definition: ServiceDefinition,
): Promise<InstallOutcome> {
  const { path } = await ownUnit(
    host,
    definition.tool,
  );
  const manager = await host.systemd.systemctl(['show-environment']);
  if (manager.code !== 0) {
    throw createError({
      name: 'ServiceManagerUnavailableError',
      message: `The systemd user manager is not reachable (${describeFailure(manager)}). `
        + 'Services are systemd user units, so this needs a login session of the user that runs catode.',
    });
  }
  await writeFileAtomic(
    path,
    renderUnit({
      home: host.home,
      ...definition,
    }),
  );
  const unit = unitName(definition.tool);
  await systemctl(
    host,
    ['daemon-reload'],
  );
  await systemctl(
    host,
    [
      'enable',
      unit,
    ],
  );
  await systemctl(
    host,
    [
      'restart',
      unit,
    ],
  );
  return {
    unitPath: path,
    running: await staysUp(
      host,
      definition.tool,
    ),
    lingering: await isLingering(host),
  };
}

/** Stops, disables and deletes the unit. Returns false when there was none. */
export async function uninstallService(
  host: ServiceHost,
  tool: string,
): Promise<boolean> {
  const {
    path,
    installed,
  } = await ownUnit(
    host,
    tool,
  );
  if (!installed) {
    return false;
  }
  const unit = unitName(tool);
  await host.systemd.systemctl([
    'disable',
    '--now',
    unit,
  ]);
  await rm(
    path,
    { force: true },
  );
  await host.systemd.systemctl(['daemon-reload']);
  await host.systemd.systemctl([
    'reset-failed',
    unit,
  ]);
  return true;
}

/** Resolves to whether the service is running afterwards. */
export async function controlService(
  host: ServiceHost,
  tool: string,
  action: 'start' | 'stop' | 'restart',
): Promise<boolean> {
  await installedUnit(
    host,
    tool,
  );
  await systemctl(
    host,
    [
      action,
      unitName(tool),
    ],
  );
  return action === 'stop'
    ? false
    : staysUp(
        host,
        tool,
      );
}

function parseProperties(output: string): Record<string, string> {
  const properties: Record<string, string> = {};
  for (const line of output.split('\n')) {
    const separator = line.indexOf('=');
    if (separator > 0) {
      properties[line.slice(
        0,
        separator,
      )] = line.slice(separator + 1);
    }
  }
  return properties;
}

export async function serviceState(
  host: ServiceHost,
  tool: string,
): Promise<ServiceState> {
  const {
    path,
    installed,
  } = await ownUnit(
    host,
    tool,
  );
  const unit = unitName(tool);
  const shown = await host.systemd.systemctl([
    'show',
    unit,
    '--property=ActiveState,SubState,UnitFileState,MainPID,NRestarts,ActiveEnterTimestamp',
  ]);
  const properties = shown.code === 0 ? parseProperties(shown.stdout) : {};
  const active = properties['ActiveState'] ?? 'unknown';
  const sub = properties['SubState'];
  const pid = Number(properties['MainPID'] ?? 0);
  const since = properties['ActiveEnterTimestamp'];
  const running = active === 'active';
  return {
    unit,
    unitPath: path,
    installed,
    enabled: properties['UnitFileState'] === 'enabled',
    running,
    state: sub === undefined || sub === '' ? active : `${active} (${sub})`,
    ...(running && since !== undefined && since !== '' ? { since } : {}),
    ...(running && pid > 0 ? { pid } : {}),
    restarts: Number(properties['NRestarts'] ?? 0),
    lingering: await isLingering(host),
  };
}

export type LogOptions = {
  lines: number;
  follow: boolean;
};

export async function showServiceLogs(
  host: ServiceHost,
  tool: string,
  options: LogOptions,
): Promise<number> {
  await installedUnit(
    host,
    tool,
  );
  return host.systemd.journalctl([
    '--user-unit',
    unitName(tool),
    '--output',
    'cat',
    '--lines',
    String(options.lines),
    ...(options.follow ? ['--follow'] : []),
  ]);
}

/** Tools that have a unit of this installation, whether or not it is running. */
export async function installedServices(host: ServiceHost): Promise<string[]> {
  let files: string[];
  try {
    files = await readdir(host.unitDir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw error;
  }
  const tools: string[] = [];
  for (const file of files.sort()) {
    const tool = toolOfUnit(file);
    if (tool === undefined) {
      continue;
    }
    const text = await readUnit(join(
      host.unitDir,
      file,
    ));
    if (text !== undefined && unitBelongsTo(
      text,
      host.home,
    )) {
      tools.push(tool);
    }
  }
  return tools;
}

export async function runningServices(host: ServiceHost): Promise<string[]> {
  const running: string[] = [];
  for (const tool of await installedServices(host)) {
    if (await isRunning(
      host,
      tool,
    )) {
      running.push(tool);
    }
  }
  return running;
}
