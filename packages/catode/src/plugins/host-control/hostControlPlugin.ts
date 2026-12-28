import type { Plugin } from '@/core/plugin';
import { z } from '@/core/zod';
import { hostControlConfigSchema } from './configSchema';
import { runShellCommand } from './runShellCommand';
import type {
  HostControlAction,
  HostControlConfig,
} from './types';

const SHELL_COMMAND_TIMEOUT_MS = 30_000;

const DESCRIPTIONS: Record<HostControlAction, string> = {
  reboot: 'Reboot the host, by running the shell command in `host-control.reboot`.',
  shutdown: 'Shut the host down, by running the shell command in `host-control.shutdown`.',
  'restart-application': 'Restart the application, by running the shell command in `host-control.restart-application`.',
};

const ACTIONS = Object.keys(DESCRIPTIONS) as HostControlAction[];

export const hostControlPlugin: Plugin<HostControlConfig> = {
  name: 'host-control',
  configSchema: hostControlConfigSchema,

  onRegister(context) {
    for (const action of ACTIONS) {
      const shellCommand = context.config[action];
      if (shellCommand === undefined) {
        continue;
      }
      context.commands.register({
        name: `host-control:${action}`,
        description: DESCRIPTIONS[action],
        schema: z.object({}),
        handler: async () => {
          context.logger.info(
            {
              action,
              shellCommand,
            },
            'host-control: running the configured shell command',
          );
          const result = await runShellCommand(
            shellCommand,
            SHELL_COMMAND_TIMEOUT_MS,
          );
          if (!result.ok) {
            context.logger.error(
              {
                action,
                reason: result.reason,
              },
              'host-control: the shell command failed',
            );
            throw context.createError({
              name: 'HostControlCommandFailedError',
              message: `The shell command for '${action}' failed: ${result.reason}`,
              metadata: { action },
            });
          }
        },
      });
    }
  },
};
