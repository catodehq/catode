import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { queries } from '@/api/queries';

const gateway = vi.hoisted(() => ({
  url: 'http://one:5040/api/v1',
  token: null as string | null,
  request: vi.fn(),
}));

vi.mock(
  '@/api/client',
  () => ({
    apiBaseUrl: () => gateway.url,
    request: gateway.request,
  }),
);
vi.mock(
  '@/stores/session',
  () => ({ token: () => gateway.token }),
);

const listing = [
  {
    name: 'screenshots:latest',
    slices: ['screenshots'],
    schema: {},
  },
];

describe(
  'queries',
  () => {
    beforeEach(() => {
      gateway.url = `http://${crypto.randomUUID()}:5040/api/v1`;
      gateway.token = null;
      gateway.request.mockReset();
    });

    it(
      'read posts the query as { name: args } and returns the result',
      async () => {
        gateway.request.mockResolvedValue({ result: { id: 'a' } });
        await expect(queries.read(
          'screenshots:latest',
          { renderer: 'kitchen' },
        )).resolves.toEqual({ id: 'a' });
        expect(gateway.request).toHaveBeenCalledWith(
          'POST',
          '/queries',
          { 'screenshots:latest': { renderer: 'kitchen' } },
        );
      },
    );

    it(
      'read sends empty args when none are given and passes a null result on',
      async () => {
        gateway.request.mockResolvedValue({ result: null });
        await expect(queries.read('screenshots:latest')).resolves.toBeNull();
        expect(gateway.request).toHaveBeenCalledWith(
          'POST',
          '/queries',
          { 'screenshots:latest': {} },
        );
      },
    );

    it(
      'read does not compile for a query that is not in QueryMap, or with wrong args',
      async () => {
        gateway.request.mockResolvedValue({ result: null });
        // @ts-expect-error -- no such query
        await queries.read('screenshots:newest');
        // @ts-expect-error -- `id` is required
        await queries.read('screenshots:get');
        await queries.read(
          'screenshots:latest',
          // @ts-expect-error -- `renderer` is a string
          { renderer: 1 },
        );
      },
    );

    it(
      'describe asks the gateway once',
      async () => {
        gateway.request.mockResolvedValue(listing);
        await expect(queries.describe()).resolves.toEqual(listing);
        await expect(queries.describe()).resolves.toEqual(listing);
        expect(gateway.request).toHaveBeenCalledTimes(1);
        expect(gateway.request).toHaveBeenCalledWith(
          'GET',
          '/queries',
        );
      },
    );

    it(
      'describe asks again for another gateway and for another token',
      async () => {
        gateway.request.mockResolvedValue(listing);
        await queries.describe();
        gateway.token = 'secret';
        await queries.describe();
        gateway.url = 'http://two:5040/api/v1';
        await queries.describe();
        expect(gateway.request).toHaveBeenCalledTimes(3);
      },
    );

    it(
      'describe does not keep a failed answer',
      async () => {
        gateway.request.mockRejectedValueOnce(new Error('offline'));
        await expect(queries.describe()).rejects.toThrow('offline');
        gateway.request.mockResolvedValue(listing);
        await expect(queries.describe()).resolves.toEqual(listing);
      },
    );
  },
);
