import type {
  Tool,
  ToolContext,
} from '@/cli';
import {
  asJson,
  jsonOption,
  runOperation,
  runRequest,
} from './cliOutput';

const DESCRIPTION = 'Run a query or list all queries. Requires a running gateway.';

export const queryTool: Tool = {
  name: 'query',
  description: DESCRIPTION,
  builder: (
    yargs,
    ctx,
  ) => jsonOption(yargs).command(
    '$0 [name] [args]',
    DESCRIPTION,
    (sub) => sub
      .positional(
        'name',
        {
          type: 'string',
          describe: 'Name of the query, for example screenshots:latest. Lists all queries if omitted.',
        },
      )
      .positional(
        'args',
        {
          type: 'string',
          default: '{}',
          describe: 'Arguments of the query as a JSON object',
        },
      ),
    (argv) => runQuery(
      ctx,
      argv['name'],
      argv['args'],
      asJson(argv),
    ),
  ),
};

async function runQuery(
  ctx: ToolContext,
  name: string | undefined,
  rawArgs: string,
  json: boolean,
): Promise<void> {
  if (name === undefined) {
    await runRequest(
      ctx,
      '/queries',
      json,
    );
    return;
  }
  await runOperation(
    ctx,
    rawArgs,
    json,
    (
      gateway,
      args,
    ) => gateway.queries.read(
      name,
      args,
    ),
  );
}
