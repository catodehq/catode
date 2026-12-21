import type { ServerResponse } from 'node:http';
import type { HttpServer } from '@/core/http';
import type { PluginContext } from '@/core/plugin';
import { API_PREFIX } from './httpHelpers';

const HEARTBEAT_INTERVAL_MS = 30_000;

/**
 * `GET /changes` — server-sent events naming each slice as it changes.
 * Carries no state: clients re-read the resource they care about, so every
 * read still goes through that route's own authorization.
 */
export function registerChangeStream(
  app: HttpServer,
  context: PluginContext,
): () => void {
  const clients = new Set<ServerResponse>();

  const broadcast = (chunk: string): void => {
    for (const client of clients) {
      client.write(chunk);
    }
  };

  const unsubscribes = context.store.getSliceNames().map((slice) => context.store
    .slice(slice)
    .subscribe(
      (state) => state,
      () => {
        broadcast(`data: ${JSON.stringify({ slice })}\n\n`);
      },
    ));

  const heartbeat = setInterval(
    () => {
      broadcast(': ping\n\n');
    },
    HEARTBEAT_INTERVAL_MS,
  );

  app.get(
    `${API_PREFIX}/changes`,
    (
      request,
      reply,
    ) => {
      reply.hijack();
      // Headers set by hooks (CORS) live on the reply, not on the raw response.
      for (const [
        name,
        value,
      ] of Object.entries(reply.getHeaders())) {
        if (value !== undefined) {
          reply.raw.setHeader(
            name,
            value,
          );
        }
      }
      reply.raw.writeHead(
        200,
        {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        },
      );
      reply.raw.write(': connected\n\n');
      clients.add(reply.raw);
      request.raw.on(
        'close',
        () => {
          clients.delete(reply.raw);
        },
      );
    },
  );

  return (): void => {
    clearInterval(heartbeat);
    for (const unsubscribe of unsubscribes) {
      unsubscribe();
    }
    for (const client of clients) {
      client.end();
    }
    clients.clear();
  };
}
