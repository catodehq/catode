import {
  hostname,
  networkInterfaces,
  uptime,
} from 'node:os';
import cors from '@fastify/cors';
import Fastify from 'fastify';
import type {
  FastifyError,
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  FastifySchemaCompiler,
  FastifySchemaValidationError,
} from 'fastify';
import { serializerCompiler } from 'fastify-type-provider-zod';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { describeAccess } from '@/core/auth';
import type { AuthResult } from '@/core/auth';
import { httpAuthnRequest } from '@/core/authn';
import type { Operation } from '@/core/authz';
import type { Command } from '@/core/command';
import type {
  HttpRequest,
  HttpServer,
  RequestCommands,
} from '@/core/http';
import { parseStrictly } from '@/core/parseStrictly';
import type { PluginContext } from '@/core/plugin';
import { parseQuery } from '@/core/query';
import {
  apiNames,
  describeResource,
  RESERVED_API_NAMES,
} from '@/core/resource';
import type { ReservedApiName } from '@/core/resource';
import {
  describeIssues,
  issueMessage,
} from '@/core/utils';
import { z } from '@/core/zod';
import {
  createError,
  isAppError,
  plainMessage,
} from '@/lib/errors';
import type { AppError } from '@/lib/errors';
import { version } from '../../../package.json';
import { API_PREFIX } from './apiPrefix';
import { registerChangeStream } from './changeStream';
import { mountResource } from './mountResource';
import type { RestApiConfig } from './types';

export async function buildServer(
  context: PluginContext,
  config: RestApiConfig,
): Promise<FastifyInstance> {
  // Invalid CIDR throws here at Fastify construction → fatal boot.
  const trustProxy = config.trustProxy.length > 0;
  const fastify = Fastify({
    logger: false,
    forceCloseConnections: true,
    ...(trustProxy ? { trustProxy: config.trustProxy } : {}),
  });
  context.onCleanup(async () => {
    await fastify.close();
  });
  fastify.setValidatorCompiler(requestValidator);
  fastify.setSerializerCompiler(serializerCompiler);

  if (config.cors !== false) {
    // @fastify/cors default methods omit PATCH/PUT/DELETE; list them explicitly.
    await fastify.register(
      cors,
      {
        origin: true,
        methods: [
          'GET',
          'HEAD',
          'PUT',
          'PATCH',
          'POST',
          'DELETE',
        ],
      },
    );
  }

  fastify.setErrorHandler((
    error: FastifyError,
    _request,
    reply,
  ) => formatError(
    error,
    reply,
  ));

  const app = fastify.withTypeProvider<ZodTypeProvider>();

  const authenticated = new WeakMap<object, Promise<AuthResult>>();
  const authenticate = (request: unknown): Promise<AuthResult> => {
    const known = authenticated.get(request as object);
    if (known !== undefined) {
      return known;
    }
    const auth = context.authn.authenticate(httpAuthnRequest(
      request as HttpRequest,
      trustProxy,
    ));
    authenticated.set(
      request as object,
      auth,
    );
    return auth;
  };

  installAuthHook(
    app,
    context,
    authenticate,
  );
  installRequestCommands(
    fastify,
    context,
    authenticate,
  );

  app.get(
    API_PREFIX,
    async (request) => ({
      name: context.deviceName,
      version,
      hostname: hostname(),
      uptime: uptime(),
      networks: filterNetworks(networkInterfaces()),
      access: describeAccess(await authenticate(request)),
    }),
  );

  const ownRoutes: Record<ReservedApiName, (scope: HttpServer) => void> = {
    changes: (scope) => {
      scope.addHook(
        'onClose',
        registerChangeStream(
          scope,
          context,
        ),
      );
    },
    commands: (scope) => {
      registerCommandRoutes(
        scope,
        context,
      );
    },
    queries: (scope) => {
      registerQueryRoutes(
        scope,
        context,
        authenticate,
      );
    },
    resources: (scope) => {
      registerResourceRoutes(
        scope,
        context,
        authenticate,
      );
    },
    settings: (scope) => {
      registerSettingsRoutes(
        scope,
        context,
      );
    },
  };
  for (const name of RESERVED_API_NAMES) {
    await fastify.register(
      async (scope) => {
        ownRoutes[name](scope.withTypeProvider<ZodTypeProvider>());
      },
      { prefix: `${API_PREFIX}/${name}` },
    );
  }

  assertApiNamesFree(context);

  for (const plugin of context.plugins) {
    for (const descriptor of plugin.resources ?? []) {
      mountResource(
        app,
        context,
        API_PREFIX,
        descriptor,
        plugin.name,
      );
    }
  }

  await mountPluginRoutes(
    fastify,
    context,
  );

  return fastify;
}

function registerSettingsRoutes(
  scope: HttpServer,
  context: PluginContext,
): void {
  scope.get(
    '/',
    { config: { read: 'settings' } },
    async () => {
      const values: Record<string, unknown> = {};
      for (const name of context.settings.pluginNames()) {
        values[name] = context.settings.get(name);
      }
      return {
        values,
        schemas: context.settings.describeJsonSchema(),
      };
    },
  );

  scope.patch(
    '/',
    {
      config: { command: 'settings:set' },
      schema: {
        body: z.record(
          z.string(),
          z.record(
            z.string(),
            z.unknown(),
          ),
        ),
      },
    },
    async (request) => {
      for (const [
        plugin,
        patch,
      ] of Object.entries(request.body)) {
        await context.commands.execute({
          'settings:set': {
            plugin,
            patch,
          },
        } as Command);
      }
      const values: Record<string, unknown> = {};
      for (const name of context.settings.pluginNames()) {
        values[name] = context.settings.get(name);
      }
      return { values };
    },
  );
}

function registerCommandRoutes(
  scope: HttpServer,
  context: PluginContext,
): void {
  scope.post(
    '/',
    {
      config: { commandInBody: true },
      schema: {
        body: z.record(
          z.string(),
          z.unknown(),
        ),
      },
    },
    async (
      request,
      reply,
    ) => {
      const result = await context.commands.execute(request.body as Command);
      reply.code(200); // RPC dispatch, not resource creation — no entity, no 201.
      return {
        ok: true,
        result,
      };
    },
  );
}

function registerQueryRoutes(
  scope: HttpServer,
  context: PluginContext,
  authenticate: (request: unknown) => Promise<AuthResult>,
): void {
  scope.get(
    '/',
    async (request) => {
      const auth = await authenticate(request);
      return context.queries.describe().filter((query) => context.authz.authorize(
        auth,
        {
          kind: 'query',
          name: query.name,
        },
      ).allowed);
    },
  );

  scope.post(
    '/',
    {
      config: { queryInBody: true },
      schema: {
        body: z.record(
          z.string(),
          z.unknown(),
        ),
      },
    },
    async (request) => {
      const {
        name,
        args,
      } = parseQuery(request.body);
      return {
        result: context.queries.read(
          name,
          args,
        ) ?? null,
      };
    },
  );
}

function registerResourceRoutes(
  scope: HttpServer,
  context: PluginContext,
  authenticate: (request: unknown) => Promise<AuthResult>,
): void {
  scope.get(
    '/',
    async (request) => {
      const auth = await authenticate(request);
      const allows = (operation: Operation): boolean => context.authz.authorize(
        auth,
        operation,
      ).allowed;
      const runnable = (command: string) => (allows({
        kind: 'command',
        name: command,
      })
        ? context.commands.getDefinition(command)
        : undefined);
      return context.plugins.flatMap((plugin) => (plugin.resources ?? [])
        .filter((descriptor) => allows({
          kind: 'read',
          ...(descriptor.readRole === undefined ? {} : { name: descriptor.name }),
        }))
        .map((descriptor) => describeResource(
          descriptor,
          plugin.name,
          runnable,
        )));
    },
  );
}

function assertApiNamesFree(context: PluginContext): void {
  const owners = new Map<string, string>(RESERVED_API_NAMES.map((name) => [
    name,
    context.pluginName,
  ]));
  for (const plugin of context.plugins) {
    for (const name of apiNames(plugin)) {
      const owner = owners.get(name);
      if (owner !== undefined && owner !== plugin.name) {
        throw context.createError({
          name: 'ApiPathTakenError',
          message: `Plugin '${plugin.name}' cannot serve ${API_PREFIX}/${name}: the path belongs to '${owner}'`,
          metadata: {
            plugin: plugin.name,
            owner,
            path: `${API_PREFIX}/${name}`,
          },
        });
      }
      owners.set(
        name,
        plugin.name,
      );
    }
  }
}

async function mountPluginRoutes(
  fastify: FastifyInstance,
  context: PluginContext,
): Promise<void> {
  for (const routes of context.pluginRoutes) {
    try {
      await fastify.register(
        async (scope) => {
          await routes.mount(scope.withTypeProvider<ZodTypeProvider>());
        },
        { prefix: `${API_PREFIX}/${routes.plugin}` },
      );
    } catch (error) {
      throw createError({
        name: 'PluginRoutesFailedError',
        component: `plugin:${routes.plugin}`,
        message: `Routes of plugin '${routes.plugin}' cannot be served: ${plainMessage(error)}`,
        cause: error,
        metadata: { plugin: routes.plugin },
      });
    }
  }
}

type RouteAuthConfig = {
  public?: boolean;
  command?: string;
  commandInBody?: boolean;
  queryInBody?: boolean;
  read?: string;
};

function installAuthHook(
  app: HttpServer,
  context: PluginContext,
  authenticate: (request: unknown) => Promise<AuthResult>,
): void {
  if (!context.authn.hasHandler()) {
    return;
  }

  app.addHook(
    'preHandler',
    async (request) => {
      // CORS preflight is answered by @fastify/cors before routing; never gate it.
      if (request.method === 'OPTIONS') {
        return;
      }
      const operation = buildOperation(request as HttpRequest);
      if (operation === null) {
        return;
      }
      await authorizeRequest(
        context,
        authenticate,
        request as HttpRequest,
        operation,
      );
    },
  );
}

function installRequestCommands(
  fastify: FastifyInstance,
  context: PluginContext,
  authenticate: (request: unknown) => Promise<AuthResult>,
): void {
  fastify.decorateRequest(
    'commands',
    {
      getter(this: FastifyRequest): RequestCommands {
        return {
          execute: async (command: Command) => {
            await authorizeRequest(
              context,
              authenticate,
              this,
              commandOperation(command),
            );
            return context.commands.execute(command);
          },
        } as RequestCommands;
      },
    },
  );
}

async function authorizeRequest(
  context: PluginContext,
  authenticate: (request: unknown) => Promise<AuthResult>,
  request: HttpRequest,
  operation: Operation,
): Promise<void> {
  const auth = await authenticate(request);
  const decision = context.authz.authorize(
    auth,
    operation,
  );
  if (decision.allowed) {
    if (auth.kind === 'principal' && (operation.kind === 'command' || operation.kind === 'write')) {
      context.logger.info(
        {
          clientId: auth.clientId,
          role: auth.role,
          operation: operation.kind === 'command' ? operation.name : operation.kind,
          method: request.method,
          url: request.url,
        },
        'authorized operation',
      );
    }
    return;
  }
  throw decision.reason === 'unauthenticated'
    ? context.createError({
        name: 'UnauthorizedError',
        message: 'Authentication required',
        metadata: {
          method: request.method,
          url: request.url,
        },
      })
    : context.createError({
        name: 'AuthorizationForbiddenError',
        message: 'Insufficient role for this operation',
        metadata: {
          method: request.method,
          url: request.url,
        },
      });
}

function buildOperation(request: HttpRequest): Operation | null {
  const config = request.routeOptions.config as RouteAuthConfig | undefined;
  if (config?.public === true) {
    return null;
  }
  if (config?.command !== undefined) {
    return {
      kind: 'command',
      name: config.command,
    };
  }
  if (config?.commandInBody === true) {
    return commandOperation(request.body);
  }
  if (config?.queryInBody === true) {
    const name = firstKey(request.body);
    return name === undefined
      ? { kind: 'read' }
      : {
          kind: 'query',
          name,
        };
  }
  if (config?.read !== undefined) {
    return {
      kind: 'read',
      name: config.read,
    };
  }
  return request.method === 'GET' || request.method === 'HEAD'
    ? { kind: 'read' }
    : { kind: 'write' };
}

function commandOperation(envelope: unknown): Operation {
  const name = firstKey(envelope);
  return name === undefined
    ? { kind: 'write' }
    : {
        kind: 'command',
        name,
      };
}

function firstKey(body: unknown): string | undefined {
  return body !== null && typeof body === 'object'
    ? Object.keys(body)[0]
    : undefined;
}

function validationErrors(error: z.ZodError): FastifySchemaValidationError[] {
  return error.issues.map(({
    path,
    code,
    message,
    ...params
  }) => ({
    keyword: code ?? 'custom',
    instancePath: `/${path.join('/')}`,
    schemaPath: `#/${path.join('/')}/${code}`,
    message,
    params,
  }));
}

// A body is checked like a command's args: a key the route's schema would drop is refused.
const requestValidator: FastifySchemaCompiler<z.ZodType> = ({
  schema,
  httpPart,
}) => (data: unknown) => {
  const result = httpPart === 'body'
    ? parseStrictly(
        schema,
        data,
      )
    : schema.safeParse(data);
  return result.success ? { value: result.data } : { error: validationErrors(result.error) };
};

type ErrorIssue = {
  in: string;
  path: string[];
  message: string;
};

const innerIssues = (value: unknown): { message: string }[] | undefined =>
  (Array.isArray(value) ? value as { message: string }[] : undefined);

function requestIssues(error: FastifyError): ErrorIssue[] {
  return (error.validation ?? []).map((item) => ({
    in: error.validationContext ?? 'body',
    path: item.instancePath.split('/').filter((segment) => segment !== ''),
    message: issueMessage({
      message: item.message ?? 'invalid',
      code: item.keyword,
      issues: innerIssues(item.params['issues']),
    }),
  }));
}

function causeIssues(error: AppError): ErrorIssue[] {
  return error.cause instanceof z.ZodError
    ? error.cause.issues.map((issue) => ({
        in: 'body',
        path: issue.path.map(String),
        message: issueMessage(issue),
      }))
    : [];
}

function formatError(
  error: FastifyError | Error,
  reply: FastifyReply,
): unknown {
  const fastifyStatus = (error as FastifyError).statusCode;
  if (isAppError(error)) {
    const statusCode = appErrorStatusCode(
      error,
      fastifyStatus,
    );
    const issues = causeIssues(error);
    reply.code(statusCode);
    return {
      error: {
        name: error.name,
        code: errorNameToCode(error.name),
        message: plainMessage(error),
        statusCode,
        ...(issues.length > 0 ? { issues } : {}),
      },
    };
  }
  if ((error as FastifyError).validation !== undefined) {
    const issues = requestIssues(error as FastifyError);
    reply.code(400);
    return {
      error: {
        name: 'InvalidRequestError',
        code: 'invalid_request',
        message: describeIssues({ issues }),
        statusCode: 400,
        issues,
      },
    };
  }
  const statusCode = fastifyStatus ?? 500;
  reply.code(statusCode);
  return {
    error: {
      name: error.name || 'InternalServerError',
      code: errorNameToCode(error.name || 'InternalServerError'),
      message: error.message || 'Internal server error',
      statusCode,
    },
  };
}

function appErrorStatusCode(
  error: AppError,
  fastifyStatus: number | undefined,
): number {
  if (fastifyStatus !== undefined) {
    return fastifyStatus;
  }
  const name = error.name;
  if (name.endsWith('NotFoundError') || name.startsWith('Unknown')) {
    return 404;
  }
  if (name.endsWith('UnauthorizedError')) {
    return 401;
  }
  if (name.endsWith('ForbiddenError') || name.endsWith('RoleExceededError')) {
    return 403;
  }
  if (
    name.endsWith('AlreadyExistsError')
    || name.endsWith('ConflictError')
    || name === 'CommandRefusedError'
  ) {
    return 409;
  }
  if (
    name.endsWith('InvalidError')
    || name.endsWith('ArgsError')
    || name.startsWith('Invalid')
    || name.startsWith('Malformed')
    || name === 'MissingDelayInputError'
    || name === 'UntilInPastError'
  ) {
    return 400;
  }
  return 500;
}

function errorNameToCode(name: string): string {
  return name
    .replace(
      /Error$/,
      '',
    )
    .replace(
      /([a-z0-9])([A-Z])/g,
      '$1_$2',
    )
    .toLowerCase();
}

function filterNetworks(interfaces: ReturnType<typeof networkInterfaces>): Record<string, Array<{
  family: string;
  address: string;
  netmask: string;
  mac: string;
  cidr: string | null;
}>> {
  const out: Record<string, Array<{
    family: string;
    address: string;
    netmask: string;
    mac: string;
    cidr: string | null;
  }>> = {};
  for (const [
    name,
    list,
  ] of Object.entries(interfaces)) {
    if (!list) {
      continue;
    }
    const external = list.filter((entry) => !entry.internal);
    if (external.length === 0) {
      continue;
    }
    out[name] = external.map((entry) => ({
      family: String(entry.family), // @types/node types family as 'IPv4'|'IPv6' but older runtimes return 4|6.
      address: entry.address,
      netmask: entry.netmask,
      mac: entry.mac,
      cidr: entry.cidr,
    }));
  }
  return out;
}
