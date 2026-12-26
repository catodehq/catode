import type {
  Arguments,
  Argv,
} from 'yargs';
import { requireInstallation } from '@/core/installation';
import {
  controlService,
  installService,
  lingerCommand,
  serviceHostFor,
  serviceState,
  showServiceLogs,
  uninstallService,
  unitName,
} from '@/core/service';
import type {
  ServiceHost,
  ServiceState,
} from '@/core/service';
import { countOf } from '@/core/utils';
import type { Tool } from './types';

type ServiceAction = (host: ServiceHost, argv: Arguments) => Promise<number | void>;

const write = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

// A sub-command reports its own failure: the CLI spine only knows about top-level tools.
const reporting = (action: ServiceAction) => async (argv: Arguments): Promise<void> => {
  try {
    const host = serviceHostFor(await requireInstallation('Managing services'));
    const code = await action(
      host,
      argv,
    );
    if (typeof code === 'number') {
      process.exitCode = code;
    }
  } catch (error) {
    process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
};

function reportStarted(
  tool: string,
  running: boolean,
): number {
  if (running) {
    write(`${unitName(tool)} is running.`);
    return 0;
  }
  process.stderr.write(`${unitName(tool)} was started but is not running. See: catode ${tool} logs\n`);
  return 1;
}

export function formatServiceState(
  tool: string,
  state: ServiceState,
): string {
  if (!state.installed) {
    return `${state.unit} is not installed. Run: catode ${tool} install`;
  }
  const details = [
    ...(state.since === undefined ? [] : [`since ${state.since}`]),
    ...(state.pid === undefined ? [] : [`pid ${String(state.pid)}`]),
    countOf(
      state.restarts,
      'restart',
    ),
  ];
  return [
    state.unit,
    `  unit     ${state.unitPath}`,
    `  state    ${state.state}, ${details.join(', ')}`,
    `  at boot  ${state.enabled ? 'enabled' : 'disabled'}, lingering ${state.lingering ? 'on' : 'off'}`,
  ].join('\n');
}

export function addServiceCommands(
  yargs: Argv,
  tool: Tool & { service: NonNullable<Tool['service']> },
): Argv {
  const name = tool.name;
  const unit = unitName(name);
  return yargs
    .command(
      'install',
      `Install ${unit} as a systemd user service, enable it at boot and start it. Run it again to rewrite the unit.`,
      (sub) => sub,
      reporting(async (host) => {
        const outcome = await installService(
          host,
          {
            tool: name,
            description: tool.service.description,
          },
        );
        write(`installed ${outcome.unitPath}`);
        write(`${unit} starts at boot.`);
        if (!outcome.lingering) {
          write(`Lingering is off for ${host.user}, so it only runs while ${host.user} is logged in. `
            + `To run it from boot: ${lingerCommand(host)}`);
        }
        return reportStarted(
          name,
          outcome.running,
        );
      }),
    )
    .command(
      'uninstall',
      `Stop ${unit}, disable it and delete the unit`,
      (sub) => sub,
      reporting(async (host) => {
        write(await uninstallService(
          host,
          name,
        )
          ? `removed ${unit}`
          : `${unit} is not installed`);
      }),
    )
    .command(
      'start',
      `Start ${unit}`,
      (sub) => sub,
      reporting(async (host) => reportStarted(
        name,
        await controlService(
          host,
          name,
          'start',
        ),
      )),
    )
    .command(
      'stop',
      `Stop ${unit} until the next boot or start`,
      (sub) => sub,
      reporting(async (host) => {
        await controlService(
          host,
          name,
          'stop',
        );
        write(`${unit} is stopped.`);
      }),
    )
    .command(
      'restart',
      `Restart ${unit}`,
      (sub) => sub,
      reporting(async (host) => reportStarted(
        name,
        await controlService(
          host,
          name,
          'restart',
        ),
      )),
    )
    .command(
      'status',
      `Show whether ${unit} is installed, enabled and running`,
      (sub) => sub,
      reporting(async (host) => {
        write(formatServiceState(
          name,
          await serviceState(
            host,
            name,
          ),
        ));
      }),
    )
    .command(
      'logs',
      `Show the output of ${unit} from the journal`,
      (sub) => sub
        .option(
          'lines',
          {
            type: 'number',
            default: 100,
            describe: 'How many past lines to show',
          },
        )
        .option(
          'follow',
          {
            type: 'boolean',
            default: true,
            describe: 'Keep printing new lines (--no-follow to print and exit)',
          },
        ),
      reporting((
        host,
        argv,
      ) => showServiceLogs(
        host,
        name,
        {
          lines: Number(argv['lines']),
          follow: argv['follow'] === true,
        },
      )),
    );
}
