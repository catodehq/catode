import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Command } from '@/core/command';
import type {
  Plugin,
  PluginContext,
} from '@/core/plugin';
import { z } from '@/core/zod';
import { buildScriptValidator } from '@/plugins/scripts';
import { devHttpConfigSchema } from './configSchema';
import type { DevHttpConfig } from './types';

export const devHttpPlugin: Plugin<DevHttpConfig> = {
  name: 'dev-http',
  configSchema: devHttpConfigSchema,
  async onStart(context) {
    const config = context.config;
    if (config.enabled === false) {
      context.logger.info('dev-http disabled by config; skipping start');
      return;
    }

    const app = buildServer(context);
    await app.listen({
      host: config.host,
      port: config.port,
    });
    context.logger.info(
      {
        host: config.host,
        port: config.port,
      },
      'dev-http listening',
    );

    context.onCleanup(async () => {
      await app.close();
    });
  },
};

export function buildServer(context: PluginContext): FastifyInstance {
  const fastify = Fastify({
    logger: false,
    // Force-close all sockets on close() — including active ones. The
    // /events/stream SSE handler keeps connections alive indefinitely, which
    // would otherwise block app.close() forever during shutdown.
    forceCloseConnections: true,
  });
  fastify.setValidatorCompiler(validatorCompiler);
  fastify.setSerializerCompiler(serializerCompiler);
  fastify.addHook(
    'onSend',
    async (
      _request,
      reply,
      payload,
    ) => {
      if (typeof payload !== 'string') {
        return payload;
      }
      const contentType = reply.getHeader('content-type');
      if (typeof contentType !== 'string' || !contentType.includes('application/json')) {
        return payload;
      }
      try {
        const pretty = stableJson(JSON.parse(payload));
        reply.header(
          'content-length',
          Buffer.byteLength(pretty),
        );
        return pretty;
      } catch {
        return payload;
      }
    },
  );
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.get(
    '/state',
    async () => context.store.getSnapshot(),
  );

  app.get(
    '/state/:slice',
    {
      schema: {
        params: z.object({ slice: z.string() }),
      },
    },
    async (
      request,
      reply,
    ) => {
      const snapshot = context.store.getSnapshot();
      const sliceName = request.params.slice;
      if (!(sliceName in snapshot)) {
        reply.code(404);
        return { error: `Slice '${sliceName}' not found` };
      }
      return snapshot[sliceName];
    },
  );

  // Precomputed once — z.toJSONSchema is non-trivial work; definitions don't change after onStart.
  const commandsSnapshot = context.commands.getDefinitions().map((definition) => ({
    name: definition.name,
    description: definition.description,
    schema: z.toJSONSchema(definition.schema),
  }));

  app.get(
    '/commands',
    async () => commandsSnapshot,
  );

  const scriptValidator = buildScriptValidator(context.commands.getDefinitions());
  const scriptSchemaSnapshot = z.toJSONSchema(scriptValidator.script);
  const scriptStepSchemaSnapshot = z.toJSONSchema(scriptValidator.step);

  app.get(
    '/scripts/schema',
    async () => scriptSchemaSnapshot,
  );

  app.get(
    '/scripts/step-schema',
    async () => scriptStepSchemaSnapshot,
  );

  app.post(
    '/commands',
    {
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
      try {
        await context.commands.execute(request.body as Command);
        return { ok: true };
      } catch (error) {
        reply.code(400);
        return {
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },
  );

  app.post(
    '/events',
    {
      schema: {
        body: z.object({
          name: z.string(),
          payload: z.unknown(),
        }),
      },
    },
    async (request) => {
      context.bus.emit(
        request.body.name,
        request.body.payload,
      );
      return { ok: true };
    },
  );

  app.get(
    '/settings',
    async () => {
      const result: Record<string, unknown> = {};
      for (const name of context.settings.pluginNames()) {
        result[name] = context.settings.get(name);
      }
      return result;
    },
  );

  app.get(
    '/settings/schema',
    async () => context.settings.describeJsonSchema(),
  );

  app.get(
    '/settings/:plugin',
    {
      schema: {
        params: z.object({ plugin: z.string() }),
      },
    },
    async (
      request,
      reply,
    ) => {
      const value = context.settings.get(request.params.plugin);
      if (value === undefined) {
        reply.code(404);
        return { error: `No settings registered for '${request.params.plugin}'` };
      }
      return value;
    },
  );

  app.get(
    '/events/stream',
    async (
      request,
      reply,
    ) => {
      reply.raw.writeHead(
        200,
        {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        },
      );
      reply.raw.write(': connected\n\n');

      const unsubscribe = context.bus.observe((
        name,
        payload,
      ) => {
        reply.raw.write(`data: ${JSON.stringify({
          name,
          payload,
        })}\n\n`);
      });

      request.raw.on(
        'close',
        unsubscribe,
      );
    },
  );

  return fastify;
}

function stableJson(value: unknown): string {
  return JSON.stringify(
    value,
    sortKeys,
    2,
  );
}

function sortKeys(
  _key: string,
  value: unknown,
): unknown {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return value;
  }
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort((
    [a],
    [b],
  ) => a.localeCompare(b)));
}
