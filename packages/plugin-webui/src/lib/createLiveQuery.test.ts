import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createLiveQuery } from '@/lib/createLiveQuery';

const gateway = vi.hoisted(() => ({
  read: vi.fn(),
  describe: vi.fn(),
  changed: (_slice: string | null): void => undefined,
}));

vi.mock(
  '@/api/queries',
  () => ({
    queries: {
      read: gateway.read,
      describe: gateway.describe,
    },
  }),
);
vi.mock(
  '@/api/changeStream',
  () => ({
    subscribeToChanges: (listener: (slice: string | null) => void) => {
      gateway.changed = listener;
      return () => undefined;
    },
  }),
);

const settled = (): Promise<void> => new Promise((resolve) => {
  setTimeout(resolve);
});

describe(
  'createLiveQuery',
  () => {
    beforeEach(() => {
      gateway.read.mockReset().mockResolvedValue([]);
      gateway.describe.mockReset().mockResolvedValue([
        {
          name: 'screenshots:latest-per-renderer',
          slices: ['screenshots'],
          schema: {},
        },
      ]);
    });

    it(
      'reads the query with its args',
      async () => {
        gateway.read.mockResolvedValue({ id: 'a' });
        const shot = createLiveQuery(
          'screenshots:latest',
          { renderer: 'kitchen' },
        );
        await settled();
        expect(gateway.read).toHaveBeenCalledWith(
          'screenshots:latest',
          { renderer: 'kitchen' },
        );
        expect(shot()).toEqual({ id: 'a' });
      },
    );

    it(
      'reads again when a slice the gateway lists for the query changes, and when the stream connects',
      async () => {
        createLiveQuery('screenshots:latest-per-renderer');
        await settled();
        gateway.changed('screenshots');
        gateway.changed(null);
        await settled();
        expect(gateway.read).toHaveBeenCalledTimes(3);
      },
    );

    it(
      'does not read again when another slice changes',
      async () => {
        createLiveQuery('screenshots:latest-per-renderer');
        await settled();
        gateway.changed('outputs');
        await settled();
        expect(gateway.read).toHaveBeenCalledTimes(1);
      },
    );

    it(
      'reads again on any change while the slices of the query are not known',
      async () => {
        gateway.describe.mockResolvedValue([]);
        createLiveQuery('screenshots:latest-per-renderer');
        await settled();
        gateway.changed('outputs');
        await settled();
        expect(gateway.read).toHaveBeenCalledTimes(2);
      },
    );
  },
);
