import type { Operation } from '@/core/authz';
import type { CommandDefinition } from '@/core/command';
import type { HttpServer } from '@/core/http';
import type { PluginContext } from '@/core/plugin';
import {
  ACTION_NAME_RULE,
  createBody,
  invalidActionName,
  keyArgument,
  keyArgumentRule,
  updateBody,
} from '@/core/resource';
import type {
  CollectionResource,
  ResourceDescriptor,
} from '@/core/resource';
import { inputJsonSchema } from '@/core/utils';
import { z } from '@/core/zod';
import type { ZodType } from '@/core/zod';
import { createError } from '@/lib/errors';
import type { ErrorName } from '@/lib/errors';

const forceQuerySchema = z.object({
  force: z.enum([
    'true',
    'false',
  ]).optional(),
});

/** What the caller of a request may do: asked of the authority, which holds the roles. */
export type PermissionsOf = (request: unknown) => Promise<(operation: Operation) => boolean>;

export function mountResource(
  app: HttpServer,
  context: PluginContext,
  prefix: string,
  descriptor: ResourceDescriptor,
  owner: string,
  permissionsOf: PermissionsOf,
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

  const createCommand = descriptor.commands?.create;
  const createSchema = createCommand === undefined
    ? undefined
    : createBody(
        descriptor,
        definitionOf(createCommand),
      );

  const computed = checkedComputed(
    context,
    descriptor,
    owner,
    createSchema,
  );
  type Entry = Record<string, unknown> | undefined;
  // What a caller is sent for an entry: the entry as it is stored, and the computed fields it may read.
  const entriesFor = async (request: unknown): Promise<(id: string) => Entry> => {
    const allows = await permissionsOf(request);
    const readable = computed.filter((field) => allows({
      kind: 'query',
      name: field.query,
    }));
    return (id) => {
      const stored = record()[id] as Entry;
      if (stored === undefined) {
        return stored;
      }
      const entry = { ...stored };
      for (const {
        field,
        query,
        argument,
      } of readable) {
        const value = context.queries.read(
          query,
          { [argument]: id },
        );
        if (value !== undefined) {
          entry[field] = value;
        }
      }
      return entry;
    };
  };

  app.get(
    base,
    readConfig,
    async (request) => {
      const entryOf = await entriesFor(request);
      return Object.keys(record()).map(entryOf);
    },
  );

  app.get(
    `${base}/:${key}`,
    {
      schema: { params: paramsSchema },
      ...readConfig,
    },
    async (request) => {
      const id = idOf(request.params);
      const entity = (await entriesFor(request))(id);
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

  if (createCommand !== undefined && createSchema !== undefined) {
    app.post(
      base,
      {
        config: { command: createCommand },
        schema: { body: createSchema },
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
        return (await entriesFor(request))(String(body[key]));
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
        return (await entriesFor(request))(id);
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

type ComputedField = {
  field: string;
  query: string;
  argument: string;
};

function checkedComputed(
  context: PluginContext,
  descriptor: CollectionResource,
  owner: string,
  createSchema: ZodType | undefined,
): ComputedField[] {
  if (descriptor.computed === undefined) {
    return [];
  }
  const { properties } = (createSchema === undefined ? {} : inputJsonSchema(createSchema)) as { properties?: Record<string, unknown> };
  const stored = Object.keys(properties ?? {});
  return Object.entries(descriptor.computed).map(([
    field,
    query,
  ]) => {
    const fail = (
      name: ErrorName,
      problem: string,
    ) => createError({
      name,
      component: 'resource',
      message: `Resource '${descriptor.name}' of plugin '${owner}' declares computed field '${field}' ${problem}`,
      metadata: {
        plugin: owner,
        resource: descriptor.name,
        field,
        query,
      },
    });
    if (field === descriptor.key || stored.includes(field)) {
      throw fail(
        'ResourceComputedInvalidError',
        'and an entry already has a field of that name',
      );
    }
    const definition = context.queries.getDefinition(query);
    if (definition === undefined) {
      throw fail(
        'ResourceQueryMissingError',
        `as query '${query}', which is not registered`,
      );
    }
    const argument = keyArgument(
      definition.schema,
      descriptor.key,
    );
    if (argument === undefined) {
      throw fail(
        'ResourceQueryInvalidError',
        `as query '${query}', which cannot be read with the entry's ${descriptor.key} alone: ${keyArgumentRule(
          descriptor.key,
          'a computed field',
          'query',
        )}`,
      );
    }
    return {
      field,
      query,
      argument,
    };
  });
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
        message: `Resource '${descriptor.name}' of plugin '${owner}' declares action '${action}' with command '${command}', which cannot be called with the entry's ${descriptor.key} alone: ${keyArgumentRule(
          descriptor.key,
          'an action',
          'command',
        )}`,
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
