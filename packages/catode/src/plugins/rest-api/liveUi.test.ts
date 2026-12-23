import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { plugin as authPlugin } from '@/plugins/auth';
import { plugin as channelsPlugin } from '@/plugins/channels';
import { plugin as managedChannelsPlugin } from '@/plugins/managed-channels';
import { buildServer } from './runtime';

const REMOTE = '203.0.113.5';

type Api = Awaited<ReturnType<typeof buildServer>>;

async function setup(options: {
  authEnabled?: boolean;
  cors?: boolean;
} = {}): Promise<{
  harness: TestHarness;
  api: Api;
}> {
  const harness = await createTestHarness({
    prefix: 'catode-restapi-live-',
    plugins: [
      channelsPlugin,
      managedChannelsPlugin,
      authPlugin,
    ],
    ...(options.authEnabled === true ? { configRaw: { auth: { enabled: true } } } : {}),
  });
  await channelsPlugin.onRegister?.(harness.pluginContextFor('channels'));
  await managedChannelsPlugin.onRegister?.(harness.pluginContextFor('managed-channels'));
  await authPlugin.onRegister?.(harness.pluginContextFor('auth'));

  const api = await buildServer(
    harness.pluginContextFor('rest-api'),
    {
      host: '127.0.0.1',
      port: 0,
      cors: options.cors ?? false,
      trustProxy: [],
    },
  );
  return {
    harness,
    api,
  };
}

async function readUntil(
  reader: ReadableStreamDefaultReader<string>,
  needle: string,
): Promise<string> {
  let received = '';
  while (!received.includes(needle)) {
    const {
      done,
      value,
    } = await reader.read();
    if (done) {
      break;
    }
    received += value;
  }
  return received;
}

describe(
  'rest-api change stream',
  () => {
    let harness: TestHarness | undefined;
    let api: Api | undefined;

    afterEach(async () => {
      await api?.close();
      await harness?.cleanup();
      api = undefined;
      harness = undefined;
    });

    it(
      'names a slice on the stream when it changes, and nothing else',
      async () => {
        ({
          harness,
          api,
        } = await setup({ cors: true }));
        const address = await api.listen({
          host: '127.0.0.1',
          port: 0,
        });
        const response = await fetch(
          `${address}/api/v1/changes`,
          { headers: { origin: 'http://ui.example' } },
        );
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe('text/event-stream');
        expect(response.headers.get('access-control-allow-origin')).toBe('http://ui.example');

        const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
        await readUntil(
          reader,
          ': connected',
        );
        await harness.commands.execute({
          'managed-channels:create': {
            name: 'news',
            url: 'https://example.com/news',
          },
        });
        const received = await readUntil(
          reader,
          'data:',
        );
        expect(received).toContain('data: {"slice":"channels"}\n\n');
        expect(received).not.toContain('example.com');
        await reader.cancel();
      },
    );

    it(
      'refuses the stream to an unauthenticated remote client when auth is on',
      async () => {
        ({
          harness,
          api,
        } = await setup({ authEnabled: true }));
        const response = await api.inject({
          method: 'GET',
          url: '/api/v1/changes',
          remoteAddress: REMOTE,
        });
        expect(response.statusCode).toBe(401);
      },
    );
  },
);
