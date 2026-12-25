import type {
  Tool,
  ToolContext,
} from '@/cli';
import {
  resolveRestBaseUrl,
  restRequest,
} from './client';
import {
  JSON_HEADERS,
  asJson,
  emit,
  jsonOption,
  parseJsonObject,
} from './cliOutput';

export const queryTool: Tool = {
  name: 'query',
  description: 'Read a query by name, or list the queries (via the REST API)',
  builder: (
    yargs,
    ctx,
  ) => jsonOption(yargs).command(
    '$0 [name] [args]',
    'Read a query by name, or list the queries',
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
  const base = await resolveRestBaseUrl(ctx.argv);
  if (name === undefined) {
    await emit(
      await restRequest(`${base}/queries`),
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
  const response = await restRequest(
    `${base}/queries`,
    {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ [name]: args }),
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
