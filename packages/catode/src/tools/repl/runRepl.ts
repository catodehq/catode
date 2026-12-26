import {
  stderr,
  stdin,
  stdout,
} from 'node:process';
import { createInterface } from 'node:readline';
import { loadConfigRaw } from '@/core/config';
import {
  describeValue,
  isPlainObject,
} from '@/core/utils';
import { createError } from '@/lib/errors';
import { devHttpConfigSchema } from '@/plugins/dev-http';

export type DispatchResult = { ok: true;
  result?: unknown; } | { ok: false;
    error: string; };
export type Dispatcher = (body: Record<string, unknown>) => Promise<DispatchResult>;
export type Lister = () => Promise<Array<{ name: string;
  description?: string; }>>;

export type ReplApi = {
  dispatch: Dispatcher;
  list: Lister;
};

export async function runRepl(argv: string[]): Promise<void> {
  const raw = await loadConfigRaw({ argv });
  const devHttp = devHttpConfigSchema.parse(raw['dev-http'] ?? {});
  const baseUrl = `http://${devHttp.host}:${String(devHttp.port)}`;

  const api = httpApi(baseUrl);

  try {
    await api.list();
  } catch (error) {
    stderr.write(`cannot reach catode at ${baseUrl}: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
    return;
  }

  const rl = createInterface({
    input: stdin,
    output: stdout,
    prompt: '> ',
    terminal: Boolean(stdin.isTTY),
  });

  rl.on(
    'line',
    (raw) => {
      void (async (): Promise<void> => {
        const result = await processReplLine(
          raw,
          api,
        );
        if (result.output) {
          stdout.write(`${result.output}\n`);
        }
        rl.prompt();
      })();
    },
  );

  rl.on(
    'close',
    () => {
      process.exitCode = 0;
    },
  );

  rl.prompt();
}

export async function processReplLine(
  raw: string,
  api: ReplApi,
): Promise<{ output: string }> {
  const line = raw.trim();
  if (!line) {
    return { output: '' };
  }

  if (line === '?' || line === 'help') {
    const definitions = await api.list();
    const lines = definitions.map((definition) => {
      const suffix = definition.description ? ` — ${definition.description}` : '';
      return `  ${definition.name}${suffix}`;
    });
    return { output: lines.join('\n') };
  }

  let body: Record<string, unknown>;
  try {
    body = parseInput(line);
  } catch (error) {
    return { output: formatError(error) };
  }

  const result = await api.dispatch(body);
  if (!result.ok) {
    return { output: `error: ${result.error}` };
  }
  return { output: result.result === undefined ? 'ok' : `ok\n${formatResult(result.result)}` };
}

function httpApi(baseUrl: string): ReplApi {
  return {
    dispatch: async (body) => {
      let response: Response;
      try {
        response = await fetch(
          `${baseUrl}/commands`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          },
        );
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
      if (response.ok) {
        const { result } = (await response.json()) as { result?: unknown };
        return {
          ok: true,
          result,
        };
      }
      const text = await response.text();
      try {
        const parsed = JSON.parse(text) as { error?: string };
        return {
          ok: false,
          error: parsed.error ?? `HTTP ${response.status}`,
        };
      } catch {
        return {
          ok: false,
          error: `HTTP ${response.status}: ${text}`,
        };
      }
    },
    list: async () => {
      const response = await fetch(`${baseUrl}/commands`);
      if (!response.ok) {
        throw createError({
          name: 'ReplFetchError',
          component: 'repl',
          message: `GET /commands returned HTTP ${response.status}`,
          metadata: { status: response.status },
        });
      }
      return (await response.json()) as Array<{
        name: string;
        description?: string;
      }>;
    },
  };
}

function parseInput(line: string): Record<string, unknown> {
  const spaceIndex = line.indexOf(' ');
  if (spaceIndex === -1) {
    return { [line]: {} };
  }

  const name = line.slice(
    0,
    spaceIndex,
  );
  const argsRaw = line.slice(spaceIndex + 1).trim();
  if (!argsRaw) {
    return { [name]: {} };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(argsRaw);
  } catch (error) {
    throw createError({
      name: 'ReplInputInvalidJsonError',
      component: 'repl',
      message: `args must be valid JSON; got: ${argsRaw}`,
      cause: error,
      metadata: { argsRaw },
    });
  }
  if (!isPlainObject(parsed)) {
    throw createError({
      name: 'ReplInputShapeError',
      component: 'repl',
      message: `args must be a JSON object; got: ${describeValue(parsed)}`,
      metadata: { argsRaw },
    });
  }
  return { [name]: parsed };
}

function formatResult(result: unknown): string {
  return JSON.stringify(
    result,
    null,
    2,
  );
}

function formatError(error: unknown): string {
  return `error: ${error instanceof Error ? error.message : String(error)}`;
}
