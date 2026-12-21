import { randomUUID } from 'node:crypto';
import { roleSchema } from '@/core/auth';
import { cmd } from '@/core/command';
import type { HttpServer } from '@/core/http';
import type { PluginContext } from '@/core/plugin';
import type { DeepReadonly } from '@/core/storage';
import { z } from '@/core/zod';
import {
  API_PREFIX,
  notFound,
} from '@/plugins/rest-api';
import {
  clientIdSchema,
  accessRequestBodySchema,
} from './schemas';
import type {
  AuthState,
  AccessClient,
} from './types';

const idParamsSchema = z.object({ id: clientIdSchema });
const approveBodySchema = z.object({ role: roleSchema.optional() });

function publicView(client: DeepReadonly<AccessClient>): Record<string, unknown> {
  const view: Record<string, unknown> = { ...client };
  delete view['tokenHash'];
  return view;
}

function accessSlice(context: PluginContext): DeepReadonly<AuthState> {
  return context.store.slice<AuthState>('access').get();
}

export function registerAuthRestRoutes(
  app: HttpServer,
  context: PluginContext,
): void {
  app.post(
    `${API_PREFIX}/access/request`,
    {
      schema: { body: accessRequestBodySchema },
      config: { public: true },
    },
    async (
      request,
      reply,
    ) => {
      const id = randomUUID();
      await context.commands.execute(cmd(
        'auth:request',
        {
          id,
          ...request.body,
        },
      ));
      reply.code(201);
      return {
        id,
        status: 'pending',
      };
    },
  );

  app.get(
    `${API_PREFIX}/access`,
    { config: { read: 'access' } },
    async () => Object.values(accessSlice(context)).map(publicView),
  );

  app.get(
    `${API_PREFIX}/access/:id`,
    {
      schema: { params: idParamsSchema },
      config: { read: 'access' },
    },
    async (
      request,
      reply,
    ) => {
      const client = accessSlice(context)[request.params.id];
      if (client === undefined) {
        return notFound(
          reply,
          `Access client '${request.params.id}' not found`,
        );
      }
      return publicView(client);
    },
  );

  app.post(
    `${API_PREFIX}/access/:id/approve`,
    {
      schema: {
        params: idParamsSchema,
        body: approveBodySchema,
      },
      config: { command: 'auth:approve' },
    },
    async (request) => {
      const { id } = request.params;
      await context.commands.execute(cmd(
        'auth:approve',
        {
          id,
          role: request.body.role,
        },
      ));
      return publicView(accessSlice(context)[id]!);
    },
  );

  app.post(
    `${API_PREFIX}/access/:id/reject`,
    {
      schema: { params: idParamsSchema },
      config: { command: 'auth:reject' },
    },
    async (
      request,
      reply,
    ) => {
      await context.commands.execute(cmd(
        'auth:reject',
        { id: request.params.id },
      ));
      reply.code(204);
    },
  );

  app.post(
    `${API_PREFIX}/access/:id/revoke`,
    {
      schema: { params: idParamsSchema },
      config: { command: 'auth:revoke' },
    },
    async (request) => {
      const { id } = request.params;
      await context.commands.execute(cmd(
        'auth:revoke',
        { id },
      ));
      return publicView(accessSlice(context)[id]!);
    },
  );
}
