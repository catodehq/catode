import type { CommandDefinition } from '@/core/command';
import type { HttpServer } from '@/core/http';
import type { PluginContext } from '@/core/plugin';
import {
  ACTION_NAME_RULE,
  createBody,
  invalidActionName,
  keyArgument,
  updateBody,
} from '@/core/resource';
import type {
  CollectionResource,
  ResourceDescriptor,
} from '@/core/resource';
import { z } from '@/core/zod';
import type { ZodType } from '@/core/zod';
import { createError } from '@/lib/errors';

const forceQuerySchema = z.object({
  force: z.enum([
    'true',
    'false',
  ]).optional(),
});

export function mountResource(
  app: HttpServer,
  context: PluginContext,
  prefix: string,
  descriptor: ResourceDescriptor,
  owner: string,
): void {
  assertSliceRegistered(
    context,
    descriptor,
    owner,
  );

  if (descriptor.readRole !== undefined) {
    context.authz.registerReadRole(
      descriptor.name,
      descriptor.readRole,
    );
  }
  const readConfig = descriptor.readRole !== undefined
    ? { config: { read: descriptor.name } }
    : {};

  const base = `${prefix}/${descriptor.name}`;

  if (descriptor.kind === 'singleton') {
    app.get(
      base,
      readConfig,
      async () => context.store.slice<Record<string, unknown>>(descriptor.slice).get(),
    );
    return;
  }

  const actions = checkedActions(
    context,
    descriptor,
    owner,
  );

  const key = descriptor.key;
  const keySchema = descriptor.keySchema ?? z.string().min(1);
  const paramsSchema = z.object({ [key]: keySchema });

  const definitionOf = (command: string): CommandDefinition => context.commands.getDefinition(command) as CommandDefinition;

  const record = (): Record<string, unknown> =>
    context.store.slice<Record<string, unknown>>(descriptor.slice).get();
  const idOf = (params: unknown): string => String((params as Record<string, unknown>)[key]);

  app.get(
    base,
    readConfig,
    async () => Object.values(record()),
  );

  app.get(
    `${base}/:${key}`,
    {
      schema: { params: paramsSchema },
      ...readConfig,
    },
    async (request) => {
      const id = idOf(request.params);
      const entity = record()[id];
      if (entity === undefined) {
        throw context.createError({
          kind: 'not-found',
          name: 'NotFoundError',
          message: `No ${descriptor.name} found for '${id}'`,
          metadata: {
            resource: descriptor.name,
            key: id,
          },
        });
      }
      return entity;
    },
  );

  const createCommand = descriptor.commands?.create;
  if (createCommand !== undefined) {
    app.post(
      base,
      {
        config: { command: createCommand },
        schema: {
          body: createBody(
            descriptor,
            definitionOf(createCommand),
          ),
        },
      },
      async (
        request,
        reply,
      ) => {
        const body = request.body as Record<string, unknown>;
        await context.commands.execute(
          createCommand,
          body,
        );
        reply.code(201);
        return record()[String(body[key])];
      },
    );
  }

  const updateCommand = descriptor.commands?.update;
  if (updateCommand !== undefined) {
    app.patch(
      `${base}/:${key}`,
      {
        config: { command: updateCommand },
        schema: {
          params: paramsSchema,
          body: patchBody(
            descriptor,
            definitionOf(updateCommand),
            owner,
          ),
        },
      },
      async (
        request,
        reply,
      ) => {
        const id = idOf(request.params);
        await context.commands.execute(
          updateCommand,
          {
            [key]: id,
            patch: request.body,
          },
        );
        reply.code(200); // PATCH updates an existing entity, not creates one — 200, not 204.
        return record()[id];
      },
    );
  }

  const deleteCommand = descriptor.commands?.delete;
  if (deleteCommand !== undefined) {
    app.delete(
      `${base}/:${key}`,
      {
        config: { command: deleteCommand },
        schema: {
          params: paramsSchema,
          querystring: descriptor.forceDelete === true ? forceQuerySchema : z.object({}),
        },
      },
      async (
        request,
        reply,
      ) => {
        const force = (request.query as { force?: string }).force === 'true';
        await context.commands.execute(
          deleteCommand,
          {
            [key]: idOf(request.params),
            ...(force ? { force: true } : {}),
          },
        );
        reply.code(204).send();
      },
    );
  }

  void app.register(async (scope) => {
    ignoreRequestBodies(scope);
    for (const {
      action,
      command,
      argument,
    } of actions) {
      scope.post(
        `${base}/:${key}/${action}`,
        {
          config: { command },
          schema: { params: paramsSchema },
        },
        async (request) => ({
          ok: true,
          result: await context.commands.execute(
            command,
            { [argument]: idOf(request.params) },
          ),
        }),
      );
    }
  });
}

// Fastify reads a request's body before the route runs and refuses one it cannot parse. An action takes the key
// from the URL and nothing else, so whatever its caller sends along is thrown away unread.
function ignoreRequestBodies(scope: HttpServer): void {
  scope.removeAllContentTypeParsers();
  scope.addContentTypeParser(
    '*',
    (
      _request,
      payload,
      done,
    ) => {
      payload.resume();
      done(null);
    },
  );
}

function patchBody(
  descriptor: CollectionResource,
  update: CommandDefinition,
  owner: string,
): ZodType {
  const body = updateBody(
    descriptor,
    update,
  );
  if (body === undefined) {
    throw createError({
      name: 'ResourceCommandInvalidError',
      component: 'resource',
      message: `Resource '${descriptor.name}' of plugin '${owner}' declares update command '${update.name}', whose arguments have no 'patch': an update command takes the entry's ${descriptor.key} and a patch`,
      metadata: {
        plugin: owner,
        resource: descriptor.name,
        command: update.name,
      },
    });
  }
  return body;
}

function assertSliceRegistered(
  context: PluginContext,
  descriptor: ResourceDescriptor,
  owner: string,
): void {
  if (!context.store.getSliceNames().includes(descriptor.slice)) {
    throw createError({
      name: 'ResourceSliceMissingError',
      component: 'resource',
      message: `Resource '${descriptor.name}' of plugin '${owner}' declares slice '${descriptor.slice}', which is not registered`,
      metadata: {
        plugin: owner,
        resource: descriptor.name,
        slice: descriptor.slice,
      },
    });
  }
}

type CheckedAction = {
  action: string;
  command: string;
  argument: string;
};

function checkedActions(
  context: PluginContext,
  descriptor: CollectionResource,
  owner: string,
): CheckedAction[] {
  const invalid = invalidActionName(descriptor);
  if (invalid !== undefined) {
    throw createError({
      name: 'ResourceActionInvalidError',
      component: 'resource',
      message: `Resource '${descriptor.name}' of plugin '${owner}' declares action '${invalid}': ${ACTION_NAME_RULE}`,
      metadata: {
        plugin: owner,
        resource: descriptor.name,
        action: invalid,
      },
    });
  }
  const registered = (
    declaredAs: string,
    name: string,
  ): CommandDefinition => {
    const definition = context.commands.getDefinition(name);
    if (definition === undefined) {
      throw createError({
        name: 'ResourceCommandMissingError',
        component: 'resource',
        message: `Resource '${descriptor.name}' of plugin '${owner}' declares ${declaredAs} command '${name}', which is not registered`,
        metadata: {
          plugin: owner,
          resource: descriptor.name,
          action: declaredAs,
          command: name,
        },
      });
    }
    return definition;
  };
  for (const [
    operation,
    name,
  ] of Object.entries(descriptor.commands ?? {})) {
    if (name !== undefined) {
      registered(
        operation,
        name,
      );
    }
  }
  return Object.entries(descriptor.actions ?? {}).map(([
    action,
    command,
  ]) => {
    const argument = keyArgument(
      registered(
        action,
        command,
      ).schema,
      descriptor.key,
    );
    if (argument === undefined) {
      throw createError({
        name: 'ResourceCommandInvalidError',
        component: 'resource',
        message: `Resource '${descriptor.name}' of plugin '${owner}' declares action '${action}' with command '${command}', which cannot be called with the entry's ${descriptor.key} alone: an action passes it as '${descriptor.key}' when the command has that argument, else as the only argument the command requires, and the command may require no other`,
        metadata: {
          plugin: owner,
          resource: descriptor.name,
          action,
          command,
        },
      });
    }
    return {
      action,
      command,
      argument,
    };
  });
}
