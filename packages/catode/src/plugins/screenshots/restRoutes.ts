import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type {
  HttpReply,
  HttpServer,
} from '@/core/http';
import type { PluginContext } from '@/core/plugin';
import { z } from '@/core/zod';
import { rendererNameSchema } from '@/schemas';
import {
  DEFAULT_RENDERER,
  findLatestScreenshot,
  findScreenshot,
} from './selectors';
import type {
  ScreenshotEntry,
  ScreenshotsState,
} from './types';

export function registerScreenshotsRestRoutes(
  app: HttpServer,
  context: PluginContext,
): void {
  const state = (): ScreenshotsState =>
    context.store.slice<ScreenshotsState>('screenshots').get() as ScreenshotsState;

  const notFound = (message: string) => context.createError({
    kind: 'not-found',
    name: 'ScreenshotNotFoundError',
    message,
  });

  const sendLatest = (
    reply: HttpReply,
    entry: ScreenshotEntry | undefined,
    renderer: string,
    field: 'path' | 'thumbPath',
  ): Promise<HttpReply> => {
    if (entry === undefined) {
      throw notFound(`No screenshots for renderer '${renderer}'`);
    }
    return sendPng(
      reply,
      entry[field],
    );
  };

  // find-my-way resolves static segments before params, so /latest beats /:id regardless of order.
  app.get(
    '/latest',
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
    '/latest/thumb',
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
    '/:renderer/latest',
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
    '/:renderer/latest/thumb',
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
    '/:id',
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
        throw notFound(`Screenshot '${request.params.id}' not found`);
      }
      return sendPng(
        reply,
        entry.path,
      );
    },
  );

  app.get(
    '/:id/thumb',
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
        throw notFound(`Screenshot '${request.params.id}' not found`);
      }
      return sendPng(
        reply,
        entry.thumbPath,
      );
    },
  );
}

async function sendPng(
  reply: HttpReply,
  path: string,
): Promise<HttpReply> {
  const stats = await stat(path);
  reply.header(
    'content-type',
    'image/png',
  );
  reply.header(
    'content-length',
    stats.size,
  );
  return reply.send(createReadStream(path));
}
