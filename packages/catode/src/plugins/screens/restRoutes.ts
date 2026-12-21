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
  screenNameSchema,
} from '@/schemas';
import type { ScreensState } from './types';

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
  { message: '`channel: null` is only valid without `duration`/`until` (clearing a screen)' },
);

export function registerScreensRestRoutes(
  app: HttpServer,
  context: PluginContext,
): void {
  const getScreen = (name: string): ScreensState[string] | undefined =>
    context.store.slice<ScreensState>('screens').get()[name];

  app.get(
    `${API_PREFIX}/screens`,
    async () => {
      const state = context.store.slice<ScreensState>('screens').get();
      return Object.entries(state).map(([
        name,
        screen,
      ]) => ({
        name,
        ...screen,
      }));
    },
  );

  app.get(
    `${API_PREFIX}/screens/:name`,
    {
      schema: {
        params: z.object({ name: screenNameSchema }),
      },
    },
    async (
      request,
      reply,
    ) => {
      const screen = getScreen(request.params.name);
      if (screen === undefined) {
        return notFound(
          reply,
          `Screen '${request.params.name}' not displaying anything`,
        );
      }
      return {
        name: request.params.name,
        ...screen,
      };
    },
  );

  app.get(
    `${API_PREFIX}/screens/:name/channel`,
    {
      schema: {
        params: z.object({ name: screenNameSchema }),
      },
    },
    async (
      request,
      reply,
    ) => {
      const screen = getScreen(request.params.name);
      if (screen === undefined) {
        return notFound(
          reply,
          `Screen '${request.params.name}' not displaying anything`,
        );
      }
      return screen;
    },
  );

  app.put(
    `${API_PREFIX}/screens/:name/channel`,
    {
      schema: {
        params: z.object({ name: screenNameSchema }),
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
          'screens:flash',
          {
            screen: request.params.name,
            channel: channel!,
            env,
            duration,
            until,
          },
        ));
      } else {
        await context.commands.execute(cmd(
          'screens:display',
          {
            screen: request.params.name,
            channel,
            env,
          },
        ));
      }
      reply.code(204).send();
    },
  );
}
