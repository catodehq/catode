import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { restRequest } from './client';

function mockFetch(response: Response | Error): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response))),
  );
}

describe(
  'restRequest',
  () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it(
      'returns parsed JSON on success',
      async () => {
        mockFetch(new Response(
          JSON.stringify([{ name: 'a' }]),
          { status: 200 },
        ));
        const result = await restRequest('http://x/api/v1/channels');
        expect(result).toEqual({
          ok: true,
          data: [{ name: 'a' }],
        });
      },
    );

    it(
      'returns data: undefined on an empty 204 body',
      async () => {
        mockFetch(new Response(
          null,
          { status: 204 },
        ));
        expect(await restRequest('http://x/api/v1/channels/a')).toEqual({
          ok: true,
          data: undefined,
        });
      },
    );

    it(
      'unwraps the rest-api error envelope to a flat message',
      async () => {
        mockFetch(new Response(
          JSON.stringify({ error: { message: `Channel 'x' not found` } }),
          { status: 404 },
        ));
        expect(await restRequest('http://x/api/v1/channels/x')).toEqual({
          ok: false,
          error: `Channel 'x' not found`,
        });
      },
    );

    it(
      'falls back to a status string when the error body has no envelope',
      async () => {
        mockFetch(new Response(
          'boom',
          { status: 500 },
        ));
        expect(await restRequest('http://x/api/v1/channels')).toEqual({
          ok: false,
          error: 'HTTP 500: boom',
        });
      },
    );

    it(
      'reports a connection failure as an error result, not a throw',
      async () => {
        mockFetch(new Error('ECONNREFUSED'));
        const result = await restRequest('http://x/api/v1/channels');
        expect(result.ok).toBe(false);
        expect(result).toMatchObject({ error: 'ECONNREFUSED' });
      },
    );
  },
);
