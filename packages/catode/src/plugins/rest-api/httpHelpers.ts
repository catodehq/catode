import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { HttpReply } from '@/core/http';

export const API_PREFIX = '/api/v1';

export function notFound(
  reply: HttpReply,
  message: string,
): unknown {
  reply.code(404);
  return {
    error: {
      name: 'NotFoundError',
      code: 'not_found',
      message,
      statusCode: 404,
    },
  };
}

export async function sendPng(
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
