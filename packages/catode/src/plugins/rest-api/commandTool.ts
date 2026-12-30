import type { Tool } from '@/cli';
import { cmd } from '@/core/command';
import {
  asJson,
  jsonOption,
  runOperation,
} from './cliOutput';

const DESCRIPTION = 'Run a command. Requires a running gateway.';

export const commandTool: Tool = {
  name: 'command',
  description: DESCRIPTION,
  builder: (
    yargs,
    ctx,
  ) => jsonOption(yargs).command(
    '$0 <name> [args]',
    DESCRIPTION,
    (sub) => sub
      .positional(
        'name',
        {
          type: 'string',
          demandOption: true,
          describe: 'Name of the command, for example outputs:display',
        },
      )
      .positional(
        'args',
        {
          type: 'string',
          default: '{}',
          describe: 'Arguments of the command as a JSON object',
        },
      ),
    (argv) => runOperation(
      ctx,
      argv['args'],
      asJson(argv),
      (
        gateway,
        args,
      ) => gateway.commands.execute(cmd(
        argv['name'],
        args,
      )),
    ),
  ),
};
