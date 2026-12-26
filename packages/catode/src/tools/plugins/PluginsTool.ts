import type {
  Arguments,
  Argv,
  Tool,
  ToolContext,
} from '@/cli';
import { loadConfigRaw } from '@/core/config';
import { currentInstallation } from '@/core/installation';
import {
  dataDirFor,
  formatPluginUpdates,
  inspectInstalledPlugins,
  installPlugin,
  npmPluginSource,
  pluginsDirFor,
  removePlugin,
  setPluginEnabled,
  updateInstalledPlugins,
} from '@/core/installedPlugins';
import type { InstalledPlugin } from '@/core/installedPlugins';
import {
  describeStartFailure,
  readPluginStartFailures,
} from '@/core/plugin';
import type { PluginStartFailure } from '@/core/plugin';
import {
  serviceHostFor,
  uninstallService,
  unitName,
} from '@/core/service';

const RESTART_NOTE = 'Restart the gateway to apply.';

const packagePositional = (yargs: Argv): Argv => yargs.positional(
  'package',
  {
    type: 'string',
    describe: 'npm package name of an installed plugin',
    demandOption: true,
  },
);

function status(entry: InstalledPlugin): string {
  if (!entry.enabled) {
    return 'disabled';
  }
  return entry.error === undefined ? `enabled  plugin '${entry.plugin?.name ?? ''}'` : `FAILED  ${entry.error}`;
}

export function formatInstalledPlugins(
  installed: readonly InstalledPlugin[],
  startFailures: readonly PluginStartFailure[],
): string[] {
  return installed.map((entry) => {
    const failure = startFailures.find((item) => item.plugin === entry.plugin?.name);
    return `${entry.packageName}@${entry.version ?? '?'}  ${status(entry)}${failure === undefined ? '' : `  ${describeStartFailure(failure)}`}`;
  });
}

type ServiceCleanup = () => Promise<void>;

/**
 * Call before a plugin stops being loaded, run the result afterwards: it removes
 * the services of that plugin's tools, which would otherwise restart forever
 * with no `catode <tool> uninstall` left to remove them.
 */
async function servicesOf(
  packageName: string,
  pluginsDir: string,
  ctx: ToolContext,
): Promise<ServiceCleanup> {
  const home = await currentInstallation();
  if (home === undefined) {
    return () => Promise.resolve();
  }
  const installed = await inspectInstalledPlugins(
    pluginsDir,
    ctx.plugins,
  );
  const tools = (installed.find((entry) => entry.packageName === packageName)?.plugin?.tools ?? [])
    .filter((tool) => tool.service !== undefined)
    .map((tool) => tool.name);
  return async () => {
    const host = serviceHostFor(home);
    for (const tool of tools) {
      if (await uninstallService(
        host,
        tool,
      )) {
        process.stdout.write(`removed ${unitName(tool)}: the plugin that provides '${tool}' is no longer loaded.\n`);
      }
    }
  };
}

// A sub-command reports its own failure: the CLI spine only knows about top-level tools.
const reporting = (
  action: (argv: Arguments, pluginsDir: string, dataDir: string) => Promise<void>,
  ctx: ToolContext,
) => async (argv: Arguments): Promise<void> => {
  try {
    const core = await loadConfigRaw({ argv: ctx.argv });
    await action(
      argv,
      pluginsDirFor(core),
      dataDirFor(core),
    );
  } catch (error) {
    process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
};

export const pluginsTool: Tool = {
  name: 'plugins',
  description: 'Install, enable, disable and remove plugins (stored in --plugins-dir, default <data-dir>/plugins; takes effect on restart)',
  builder: (
    yargs,
    ctx,
  ) => yargs
    .command(
      'install <spec>',
      'Install and enable a plugin. `spec` is anything npm installs: a package name, name@version, a tarball, or a directory.',
      (sub) => sub
        .positional(
          'spec',
          {
            type: 'string',
            describe: 'npm package spec',
            demandOption: true,
          },
        )
        .option(
          'link',
          {
            type: 'boolean',
            default: false,
            describe: 'symlink a local directory instead of copying it, so a rebuild needs no reinstall. '
              + 'The plugin then imports the @catode/catode found from its own folder, which has to be this catode: '
              + 'run the catode that is the plugin\'s dev dependency. Refused otherwise',
          },
        ),
      reporting(
        async (
          argv,
          pluginsDir,
        ) => {
          const packageName = await installPlugin(
            pluginsDir,
            String(argv['spec']),
            {
              link: argv['link'] === true,
              bundled: ctx.plugins,
            },
          );
          process.stdout.write(`installed and enabled ${packageName}. ${RESTART_NOTE}\n`);
        },
        ctx,
      ),
    )
    .command(
      'list',
      'List installed plugins, whether each one loads, and whether the last gateway start left it out',
      (sub) => sub,
      reporting(
        async (
          _argv,
          pluginsDir,
          dataDir,
        ) => {
          const installed = await inspectInstalledPlugins(
            pluginsDir,
            ctx.plugins,
          );
          if (installed.length === 0) {
            process.stdout.write('no plugins installed\n');
            return;
          }
          const lines = formatInstalledPlugins(
            installed,
            await readPluginStartFailures(dataDir),
          );
          process.stdout.write(`${lines.join('\n')}\n`);
        },
        ctx,
      ),
    )
    .command(
      'update [package]',
      'Bring installed plugins to the newest version. Pinned plugins are skipped; a disabled one is updated only when named.',
      (sub) => sub.positional(
        'package',
        {
          type: 'string',
          describe: 'npm package name of an installed plugin',
        },
      ),
      reporting(
        async (
          argv,
          pluginsDir,
        ) => {
          const updates = await updateInstalledPlugins(
            pluginsDir,
            {
              source: npmPluginSource,
              bundled: ctx.plugins,
              only: typeof argv['package'] === 'string' ? argv['package'] : undefined,
            },
          );
          if (updates.length === 0) {
            process.stdout.write('no plugins installed\n');
            return;
          }
          process.stdout.write(`${formatPluginUpdates(updates).join('\n')}\n`);
          if (updates.some((update) => update.result === 'updated')) {
            process.stdout.write(`${RESTART_NOTE}\n`);
          }
          if (updates.some((update) => update.result === 'failed')) {
            process.exitCode = 1;
          }
        },
        ctx,
      ),
    )
    .command(
      'enable <package>',
      'Load an installed plugin at the next start',
      packagePositional,
      reporting(
        async (
          argv,
          pluginsDir,
        ) => {
          await setPluginEnabled(
            pluginsDir,
            String(argv['package']),
            true,
          );
          process.stdout.write(`enabled ${String(argv['package'])}. ${RESTART_NOTE}\n`);
        },
        ctx,
      ),
    )
    .command(
      'disable <package>',
      'Keep a plugin installed but stop loading it',
      packagePositional,
      reporting(
        async (
          argv,
          pluginsDir,
        ) => {
          const removeServices = await servicesOf(
            String(argv['package']),
            pluginsDir,
            ctx,
          );
          await setPluginEnabled(
            pluginsDir,
            String(argv['package']),
            false,
          );
          await removeServices();
          process.stdout.write(`disabled ${String(argv['package'])}. ${RESTART_NOTE}\n`);
        },
        ctx,
      ),
    )
    .command(
      'remove <package>',
      'Uninstall a plugin',
      packagePositional,
      reporting(
        async (
          argv,
          pluginsDir,
        ) => {
          const removeServices = await servicesOf(
            String(argv['package']),
            pluginsDir,
            ctx,
          );
          await removePlugin(
            pluginsDir,
            String(argv['package']),
          );
          await removeServices();
          process.stdout.write(`removed ${String(argv['package'])}. ${RESTART_NOTE}\n`);
        },
        ctx,
      ),
    )
    .demandCommand(
      1,
      'Specify a plugins sub-command.',
    ),
};
