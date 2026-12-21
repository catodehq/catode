import { cmd } from '@/core/command';
import type {
  HttpReply,
  HttpServer,
} from '@/core/http';
import type { PluginContext } from '@/core/plugin';
import { z } from '@/core/zod';
import {
  API_PREFIX,
  notFound,
  sendPng,
} from '@/plugins/rest-api';
import { rendererNameSchema } from '@/schemas';
import {
  findLatestScreenshot,
  findScreenshot,
  listScreenshots,
} from './selectors';
import type {
  ScreenshotEntry,
  ScreenshotsState,
} from './types';

const DEFAULT_RENDERER = 'main';

export function registerScreenshotsRestRoutes(
  app: HttpServer,
  context: PluginContext,
): void {
  const state = (): ScreenshotsState =>
    context.store.slice<ScreenshotsState>('screenshots').get() as ScreenshotsState;

  app.get(
    `${API_PREFIX}/screenshots`,
    async () => listScreenshots(state()).map(toResource),
  );

  app.post(
    `${API_PREFIX}/screenshots`,
    async (
      _request,
      reply,
    ) => {
      await context.commands.execute(cmd(
        'screenshots:capture',
        {},
      ));
      reply.code(202);
      return { ok: true };
    },
  );

  // find-my-way resolves static segments before params, so /latest beats /:id regardless of order.
  app.get(
    `${API_PREFIX}/screenshots/latest`,
    async (
      _request,
      reply,
    ) => sendLatest(
      reply,
      findLatestScreenshot(
        state(),
        DEFAULT_RENDERER,
      ),
      DEFAULT_RENDERER,
      'path',
    ),
  );

  app.get(
    `${API_PREFIX}/screenshots/latest/thumb`,
    async (
      _request,
      reply,
    ) => sendLatest(
      reply,
      findLatestScreenshot(
        state(),
        DEFAULT_RENDERER,
      ),
      DEFAULT_RENDERER,
      'thumbPath',
    ),
  );

  app.get(
    `${API_PREFIX}/screenshots/:renderer/latest`,
    {
      schema: {
        params: z.object({ renderer: rendererNameSchema }),
      },
    },
    async (
      request,
      reply,
    ) => sendLatest(
      reply,
      findLatestScreenshot(
        state(),
        request.params.renderer,
      ),
      request.params.renderer,
      'path',
    ),
  );

  app.get(
    `${API_PREFIX}/screenshots/:renderer/latest/thumb`,
    {
      schema: {
        params: z.object({ renderer: rendererNameSchema }),
      },
    },
    async (
      request,
      reply,
    ) => sendLatest(
      reply,
      findLatestScreenshot(
        state(),
        request.params.renderer,
      ),
      request.params.renderer,
      'thumbPath',
    ),
  );

  app.get(
    `${API_PREFIX}/screenshots/:id`,
    {
      schema: {
        params: z.object({ id: z.string().min(1) }),
      },
    },
    async (
      request,
      reply,
    ) => {
      const entry = findScreenshot(
        state(),
        request.params.id,
      );
      if (entry === undefined) {
        return notFound(
          reply,
          `Screenshot '${request.params.id}' not found`,
        );
      }
      return sendPng(
        reply,
        entry.path,
      );
    },
  );

  app.get(
    `${API_PREFIX}/screenshots/:id/thumb`,
    {
      schema: {
        params: z.object({ id: z.string().min(1) }),
      },
    },
    async (
      request,
      reply,
    ) => {
      const entry = findScreenshot(
        state(),
        request.params.id,
      );
      if (entry === undefined) {
        return notFound(
          reply,
          `Screenshot '${request.params.id}' not found`,
        );
      }
      return sendPng(
        reply,
        entry.thumbPath,
      );
    },
  );
}

function sendLatest(
  reply: HttpReply,
  entry: ScreenshotEntry | undefined,
  renderer: string,
  field: 'path' | 'thumbPath',
): unknown {
  if (entry === undefined) {
    return notFound(
      reply,
      `No screenshots for renderer '${renderer}'`,
    );
  }
  return sendPng(
    reply,
    entry[field],
  );
}

function toResource(entry: ScreenshotEntry): Omit<ScreenshotEntry, 'path' | 'thumbPath'> & {
  url: string;
  thumbUrl: string;
} {
  const {
    path: _path,
    thumbPath: _thumbPath,
    ...rest
  } = entry;
  return {
    ...rest,
    url: `${API_PREFIX}/screenshots/${entry.id}`,
    thumbUrl: `${API_PREFIX}/screenshots/${entry.id}/thumb`,
  };
}
