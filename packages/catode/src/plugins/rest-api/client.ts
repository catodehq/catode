import { commandFrom } from '@/core/command';
import type { Command } from '@/core/command';
import { loadConfigRaw } from '@/core/config';
import type {
  CommandArgs,
  CommandArgsParameter,
  CommandMap,
  CommandResult,
  QueryArgsParameter,
  QueryMap,
  RemoteQueryResult,
} from '@catode/catode/wire';
import { API_PREFIX } from './apiPrefix';
import { restApiConfigSchema } from './configSchema';

export type GatewayResult<T = unknown>
  = | { ok: true;
    data: T; }
    | { ok: false;
      error: string; };

export type GatewayRequest = {
  method?: string;
  body?: unknown;
};

export type GatewayClient = {
  request: (path: string, request?: GatewayRequest) => Promise<GatewayResult>;
  /** Runs a command of the gateway and gives what it returned. Typed from `CommandMap`, like `context.commands.execute`. */
  commands: {
    execute: {
      <N extends string>(name: string extends N ? N : never, args?: Record<string, unknown>): Promise<GatewayResult>;
      <K extends keyof CommandMap>(command: Record<K, CommandArgs<K>>): Promise<GatewayResult<CommandResult<K>>>;
      (command: Command): Promise<GatewayResult>;
      <K extends keyof CommandMap>(name: K, ...args: CommandArgsParameter<K>): Promise<GatewayResult<CommandResult<K>>>;
    };
  };
  /** Reads a query of the gateway. Typed from `QueryMap`, like `context.queries.read`. */
  queries: {
    read: {
      <K extends keyof QueryMap>(name: K, ...args: QueryArgsParameter<K>): Promise<GatewayResult<RemoteQueryResult<K>>>;
      <N extends string>(name: string extends N ? N : never, args?: Record<string, unknown>): Promise<GatewayResult>;
    };
  };
};

export type GatewayClientOptions = {
  url?: string;
  token?: string;
};

const WILDCARD_HOSTS = new Set([
  '0.0.0.0',
  '::',
]);

export async function gatewayClient(
  argv: string[],
  options: GatewayClientOptions = {},
): Promise<GatewayClient> {
  const origin = options.url === undefined || options.url === ''
    ? await configuredOrigin(argv)
    : options.url.replace(
        /\/+$/,
        '',
      );
  const token = options.token ?? process.env['CATODE_TOKEN'];
  const authorization = token === undefined || token === '' ? {} : { authorization: `Bearer ${token}` };

  const request: GatewayClient['request'] = (
    path,
    {
      method = 'GET',
      body,
    } = {},
  ) => send(
    `${origin}${API_PREFIX}${path}`,
    body === undefined
      ? {
          method,
          headers: authorization,
        }
      : {
          method,
          headers: {
            ...authorization,
            'content-type': 'application/json',
          },
          body: JSON.stringify(body),
        },
  );

  const resultOf = async (
    path: string,
    envelope: Record<string, unknown>,
  ): Promise<GatewayResult> => {
    const response = await request(
      path,
      {
        method: 'POST',
        body: envelope,
      },
    );
    return response.ok
      ? {
          ok: true,
          data: (response.data as { result?: unknown }).result,
        }
      : response;
  };

  const execute = (
    command: string | Command,
    args?: unknown,
  ): Promise<GatewayResult> => resultOf(
    '/commands',
    commandFrom(
      command,
      args,
    ),
  );

  function read<K extends keyof QueryMap>(
    name: K,
    ...args: QueryArgsParameter<K>
  ): Promise<GatewayResult<RemoteQueryResult<K>>>;
  function read<N extends string>(
    name: string extends N ? N : never,
    args?: Record<string, unknown>,
  ): Promise<GatewayResult>;
  function read(
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<GatewayResult> {
    return resultOf(
      '/queries',
      { [name]: args },
    );
  }

  return {
    request,
    commands: { execute: execute as GatewayClient['commands']['execute'] },
    queries: { read },
  };
}

async function configuredOrigin(argv: string[]): Promise<string> {
  const raw = await loadConfigRaw({ argv });
  const restApi = restApiConfigSchema.parse(raw['rest-api'] ?? {});
  const host = WILDCARD_HOSTS.has(restApi.host) ? '127.0.0.1' : restApi.host;
  return `http://${host.includes(':') ? `[${host}]` : host}:${String(restApi.port)}`;
}

async function send(
  url: string,
  init: RequestInit,
): Promise<GatewayResult> {
  let response: Response;
  try {
    response = await fetch(
      url,
      init,
    );
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  const text = await response.text();

  if (!response.ok) {
    return {
      ok: false,
      error: extractError(
        text,
        response.status,
      ),
    };
  }

  if (text === '') {
    return {
      ok: true,
      data: undefined,
    };
  }
  try {
    return {
      ok: true,
      data: JSON.parse(text),
    };
  } catch {
    return {
      ok: true,
      data: text,
    };
  }
}

function extractError(
  text: string,
  status: number,
): string {
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } | string };
    const message = typeof parsed.error === 'string'
      ? parsed.error
      : parsed.error?.message;
    return message ?? `HTTP ${String(status)}`;
  } catch {
    return text === '' ? `HTTP ${String(status)}` : `HTTP ${String(status)}: ${text}`;
  }
}
