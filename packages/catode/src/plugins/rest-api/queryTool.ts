import type {
  Tool,
  ToolContext,
} from '@/cli';
import { gatewayClient } from './client';
import {
  asJson,
  emit,
  jsonOption,
  parseJsonObject,
  runRequest,
} from './cliOutput';

const DESCRIPTION = 'Read a query by name, or list the queries (via the REST API)';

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
          describe: 'the query, e.g. screenshots:latest; omit to list the queries',
        },
      )
      .positional(
        'args',
        {
          type: 'string',
          default: '{}',
          describe: 'the query\'s arguments as a JSON object',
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
  const args = parseJsonObject(
    rawArgs,
    'args',
  );
  if (args === undefined) {
    return;
  }
  const gateway = await gatewayClient(ctx.argv);
  const response = await gateway.request(
    '/queries',
    {
      method: 'POST',
      body: { [name]: args },
    },
  );
  await emit(
    response.ok
      ? {
          ok: true,
          data: (response.data as { result: unknown }).result,
        }
      : response,
    json,
  );
}
