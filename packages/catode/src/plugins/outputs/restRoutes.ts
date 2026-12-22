import { cmd } from '@/core/command';
import type { HttpServer } from '@/core/http';
import type { PluginContext } from '@/core/plugin';
import { z } from '@/core/zod';
import {
  API_PREFIX,
  notFound,
} from '@/plugins/rest-api';
import {
  channelNameSchema,
  envSchema,
  outputNameSchema,
} from '@/schemas';
import type { OutputsState } from './types';

const channelBodySchema = z.object({
  channel: channelNameSchema.nullable(),
  env: envSchema.optional(),
  duration: z.string().min(1).optional(),
  until: z.string().min(1).optional(),
}).refine(
  (value) => !(value.duration !== undefined && value.until !== undefined),
  { message: 'Provide at most one of `duration` or `until`' },
).refine(
  (value) => value.channel !== null || (value.duration === undefined && value.until === undefined),
  { message: '`channel: null` is only valid without `duration`/`until` (clearing an output)' },
);

export function registerOutputsRestRoutes(
  app: HttpServer,
  context: PluginContext,
): void {
  const getOutput = (name: string): OutputsState[string] | undefined =>
    context.store.slice<OutputsState>('outputs').get()[name];

  app.get(
    `${API_PREFIX}/outputs`,
    async () => {
      const state = context.store.slice<OutputsState>('outputs').get();
      return Object.entries(state).map(([
        name,
        output,
      ]) => ({
        name,
        ...output,
      }));
    },
  );

  app.get(
    `${API_PREFIX}/outputs/:name`,
    {
      schema: {
        params: z.object({ name: outputNameSchema }),
      },
    },
    async (
      request,
      reply,
    ) => {
      const output = getOutput(request.params.name);
      if (output === undefined) {
        return notFound(
          reply,
          `Output '${request.params.name}' not displaying anything`,
        );
      }
      return {
        name: request.params.name,
        ...output,
      };
    },
  );

  app.get(
    `${API_PREFIX}/outputs/:name/channel`,
    {
      schema: {
        params: z.object({ name: outputNameSchema }),
      },
    },
    async (
      request,
      reply,
    ) => {
      const output = getOutput(request.params.name);
      if (output === undefined) {
        return notFound(
          reply,
          `Output '${request.params.name}' not displaying anything`,
        );
      }
      return output;
    },
  );

  app.put(
    `${API_PREFIX}/outputs/:name/channel`,
    {
      schema: {
        params: z.object({ name: outputNameSchema }),
        body: channelBodySchema,
      },
    },
    async (
      request,
      reply,
    ) => {
      const {
        channel,
        env,
        duration,
        until,
      } = request.body;
      const isFlash = duration !== undefined || until !== undefined;
      if (isFlash) {
        // channel is non-null here: the schema refine above rejects null+delay combos
        await context.commands.execute(cmd(
          'outputs:flash',
          {
            output: request.params.name,
            channel: channel!,
            env,
            duration,
            until,
          },
        ));
      } else {
        await context.commands.execute(cmd(
          'outputs:display',
          {
            output: request.params.name,
            channel,
            env,
          },
        ));
      }
      reply.code(204).send();
    },
  );
}
