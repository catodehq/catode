import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { cmd } from '@/core/command';
import { gatewayClient } from './client';

function mockFetch(response: Response | Error = new Response(
  '{}',
  { status: 200 },
)): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response)));
  vi.stubGlobal(
    'fetch',
    fetchMock,
  );
  return fetchMock;
}

function sent(fetchMock: ReturnType<typeof vi.fn>): {
  url: string;
  init: RequestInit & { headers: Record<string, string> };
} {
  const [
    url,
    init,
  ] = fetchMock.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
  return {
    url,
    init,
  };
}

describe(
  'gatewayClient',
  () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    });

    describe(
      'where the request goes',
      () => {
        it(
          'uses the rest-api address of the config, under the API root',
          async () => {
            const fetchMock = mockFetch();
            const gateway = await gatewayClient([]);
            await gateway.request('/channels');
            expect(sent(fetchMock).url).toBe('http://127.0.0.1:5040/api/v1/channels');
          },
        );

        it(
          'reads host and port from the arguments of the command',
          async () => {
            const fetchMock = mockFetch();
            const gateway = await gatewayClient([
              '--rest-api.host',
              '10.0.0.7',
              '--rest-api.port',
              '6040',
            ]);
            await gateway.request('/acme/things?all=true');
            expect(sent(fetchMock).url).toBe('http://10.0.0.7:6040/api/v1/acme/things?all=true');
          },
        );

        it.each([
          [
            '0.0.0.0',
            'http://127.0.0.1:5040/api/v1/channels',
          ],
          [
            '::',
            'http://127.0.0.1:5040/api/v1/channels',
          ],
          [
            '::1',
            'http://[::1]:5040/api/v1/channels',
          ],
        ])(
          'turns the bind host %s into an address to connect to',
          async (
            host,
            url,
          ) => {
            const fetchMock = mockFetch();
            const gateway = await gatewayClient([
              '--rest-api.host',
              host,
            ]);
            await gateway.request('/channels');
            expect(sent(fetchMock).url).toBe(url);
          },
        );

        it(
          'uses a given url in place of the config',
          async () => {
            const fetchMock = mockFetch();
            const gateway = await gatewayClient(
              [
                '--rest-api.port',
                '6040',
              ],
              { url: 'http://signage.example:5040/' },
            );
            await gateway.request('/channels');
            expect(sent(fetchMock).url).toBe('http://signage.example:5040/api/v1/channels');
          },
        );
      },
    );

    describe(
      'the token',
      () => {
        it(
          'sends none when none is given and CATODE_TOKEN is not set',
          async () => {
            vi.stubEnv(
              'CATODE_TOKEN',
              '',
            );
            const fetchMock = mockFetch();
            const gateway = await gatewayClient([]);
            await gateway.request('/channels');
            expect(sent(fetchMock).init.headers).toEqual({});
          },
        );

        it(
          'sends CATODE_TOKEN as a bearer token',
          async () => {
            vi.stubEnv(
              'CATODE_TOKEN',
              'from-env',
            );
            const fetchMock = mockFetch();
            const gateway = await gatewayClient([]);
            await gateway.request('/channels');
            expect(sent(fetchMock).init.headers).toEqual({ authorization: 'Bearer from-env' });
          },
        );

        it(
          'sends a given token in place of CATODE_TOKEN',
          async () => {
            vi.stubEnv(
              'CATODE_TOKEN',
              'from-env',
            );
            const fetchMock = mockFetch();
            const gateway = await gatewayClient(
              [],
              { token: 'given' },
            );
            await gateway.request('/channels');
            expect(sent(fetchMock).init.headers).toEqual({ authorization: 'Bearer given' });
          },
        );
      },
    );

    describe(
      'the request',
      () => {
        it(
          'is a GET without a body unless told otherwise',
          async () => {
            const fetchMock = mockFetch();
            const gateway = await gatewayClient([]);
            await gateway.request('/channels');
            const { init } = sent(fetchMock);
            expect(init.method).toBe('GET');
            expect(init.body).toBeUndefined();
          },
        );

        it(
          'sends a body as JSON',
          async () => {
            const fetchMock = mockFetch();
            const gateway = await gatewayClient(
              [],
              { token: 'given' },
            );
            await gateway.request(
              '/certs',
              {
                method: 'POST',
                body: { name: 'a' },
              },
            );
            const { init } = sent(fetchMock);
            expect(init.method).toBe('POST');
            expect(init.body).toBe('{"name":"a"}');
            expect(init.headers).toEqual({
              authorization: 'Bearer given',
              'content-type': 'application/json',
            });
          },
        );
      },
    );

    describe(
      'the result',
      () => {
        it(
          'is the parsed JSON on success',
          async () => {
            mockFetch(new Response(
              JSON.stringify([{ name: 'a' }]),
              { status: 200 },
            ));
            const gateway = await gatewayClient([]);
            expect(await gateway.request('/channels')).toEqual({
              ok: true,
              data: [{ name: 'a' }],
            });
          },
        );

        it(
          'has data: undefined for an empty 204 body',
          async () => {
            mockFetch(new Response(
              null,
              { status: 204 },
            ));
            const gateway = await gatewayClient([]);
            expect(await gateway.request(
              '/channels/a',
              { method: 'DELETE' },
            )).toEqual({
              ok: true,
              data: undefined,
            });
          },
        );

        it(
          'is the message of the rest-api error envelope on failure',
          async () => {
            mockFetch(new Response(
              JSON.stringify({ error: { message: `Channel 'x' not found` } }),
              { status: 404 },
            ));
            const gateway = await gatewayClient([]);
            expect(await gateway.request('/channels/x')).toEqual({
              ok: false,
              error: `Channel 'x' not found`,
            });
          },
        );

        it(
          'is the status and the text when the error body has no envelope',
          async () => {
            mockFetch(new Response(
              'boom',
              { status: 500 },
            ));
            const gateway = await gatewayClient([]);
            expect(await gateway.request('/channels')).toEqual({
              ok: false,
              error: 'HTTP 500: boom',
            });
          },
        );

        it(
          'reports a connection failure as an error result, not a throw',
          async () => {
            mockFetch(new Error('ECONNREFUSED'));
            const gateway = await gatewayClient([]);
            expect(await gateway.request('/channels')).toEqual({
              ok: false,
              error: 'ECONNREFUSED',
            });
          },
        );
      },
    );

    describe(
      'commands.execute',
      () => {
        it(
          'posts the command to /commands and gives what it returned',
          async () => {
            const fetchMock = mockFetch(Response.json({
              ok: true,
              result: { id: 'door' },
            }));
            const gateway = await gatewayClient([]);

            const response = await gateway.commands.execute(cmd(
              'notifications:show',
              {
                id: 'door',
                title: 'Door open',
              },
            ));

            expect(sent(fetchMock).url).toBe('http://127.0.0.1:5040/api/v1/commands');
            expect(sent(fetchMock).init.method).toBe('POST');
            expect(JSON.parse(sent(fetchMock).init.body as string)).toEqual({
              'notifications:show': {
                id: 'door',
                title: 'Door open',
              },
            });
            expect(response.ok && response.data.id).toBe('door');
          },
        );

        it(
          'has data: undefined for a command that returned nothing',
          async () => {
            mockFetch(Response.json({ ok: true }));
            const gateway = await gatewayClient([]);
            expect(await gateway.commands.execute(cmd(
              'notifications:cancel',
              { id: 'door' },
            ))).toEqual({
              ok: true,
              data: undefined,
            });
          },
        );

        it(
          'passes a refusal on as an error result',
          async () => {
            mockFetch(Response.json(
              { error: { message: 'Unknown command: desk:open' } },
              { status: 404 },
            ));
            const gateway = await gatewayClient([]);
            const name: string = 'desk:open';
            expect(await gateway.commands.execute({ [name]: {} })).toEqual({
              ok: false,
              error: 'Unknown command: desk:open',
            });
          },
        );

        it(
          'does not compile for a name that is no command or args that do not fit',
          async () => {
            const gateway = await gatewayClient([]);
            const neverCalled = async (): Promise<void> => {
              await gateway.commands.execute(cmd(
                // @ts-expect-error -- no such command
                'notifications:shwo',
                {},
              ));
              // @ts-expect-error -- `id` is a string
              await gateway.commands.execute(cmd(
                'notifications:cancel',
                { id: 1 },
              ));
            };
            expect(neverCalled).toBeTypeOf('function');
          },
        );
      },
    );

    describe(
      'queries.read',
      () => {
        it(
          'posts the query to /queries and gives its result',
          async () => {
            const fetchMock = mockFetch(Response.json({
              result: {
                name: 'menu',
                provider: 'managed-channels',
                url: 'https://example.com/',
              },
            }));
            const gateway = await gatewayClient([]);

            const response = await gateway.queries.read(
              'channels:get',
              { name: 'menu' },
            );

            expect(sent(fetchMock).url).toBe('http://127.0.0.1:5040/api/v1/queries');
            expect(JSON.parse(sent(fetchMock).init.body as string)).toEqual({ 'channels:get': { name: 'menu' } });
            expect(response.ok && response.data?.url).toBe('https://example.com/');
          },
        );

        it(
          'sends empty args when none are given',
          async () => {
            const fetchMock = mockFetch(Response.json({ result: [] }));
            const gateway = await gatewayClient([]);
            await gateway.queries.read('screenshots:list');
            expect(JSON.parse(sent(fetchMock).init.body as string)).toEqual({ 'screenshots:list': {} });
          },
        );

        it(
          'has data: null where the query returned nothing',
          async () => {
            mockFetch(Response.json({ result: null }));
            const gateway = await gatewayClient([]);
            expect(await gateway.queries.read(
              'channels:get',
              { name: 'gone' },
            )).toEqual({
              ok: true,
              data: null,
            });
          },
        );

        it(
          'does not compile for a name that is no query or args that do not fit',
          async () => {
            const gateway = await gatewayClient([]);
            const neverCalled = async (): Promise<void> => {
              // @ts-expect-error -- no such query
              await gateway.queries.read('channels:gte');
              // @ts-expect-error -- `name` is required
              await gateway.queries.read('channels:get');
            };
            expect(neverCalled).toBeTypeOf('function');
          },
        );
      },
    );
  },
);
