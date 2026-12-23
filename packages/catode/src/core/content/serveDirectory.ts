import { stat } from 'node:fs/promises';
import type { HttpServer } from '@/core/http';
import { createError } from '@/lib/errors';

/** Serves the files in `directory`, an absolute path, at the root of `app`. Dotfiles are not served. */
export async function serveDirectory(
  app: HttpServer,
  directory: string,
): Promise<void> {
  const stats = await stat(directory).catch(() => undefined);
  if (stats?.isDirectory() !== true) {
    throw createError({
      name: 'ContentDirectoryMissingError',
      message: `Content directory '${directory}' does not exist`,
      metadata: { directory },
    });
  }
  const { default: fastifyStatic } = await import('@fastify/static');
  await app.register(
    fastifyStatic,
    {
      root: directory,
      dotfiles: 'ignore',
      decorateReply: false,
    },
  );
}
