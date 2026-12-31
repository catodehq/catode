import {
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from 'vitest';
import {
  commands,
  notifications,
} from '@/api/resources';

const gateway = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock(
  '@/api/client',
  () => ({
    apiBaseUrl: () => 'http://one:5040/api/v1',
    request: gateway.request,
  }),
);

describe(
  'commands.execute',
  () => {
    beforeEach(() => {
      gateway.request.mockReset();
    });

    it(
      'posts the command as { name: args } and returns its result',
      async () => {
        gateway.request.mockResolvedValue({
          ok: true,
          result: { id: 'a' },
        });
        await expect(commands.execute(
          'notifications:show',
          { title: 'Lunch' },
        )).resolves.toEqual({ id: 'a' });
        expect(gateway.request).toHaveBeenCalledWith(
          'POST',
          '/commands',
          { 'notifications:show': { title: 'Lunch' } },
        );
      },
    );

    it(
      'returns undefined for a command without a result',
      async () => {
        gateway.request.mockResolvedValue({ ok: true });
        await expect(commands.execute('unlock')).resolves.toBeUndefined();
        expect(gateway.request).toHaveBeenCalledWith(
          'POST',
          '/commands',
          { unlock: {} },
        );
      },
    );

    it(
      'types the result from CommandMap',
      async () => {
        gateway.request.mockResolvedValue({
          ok: true,
          result: { id: 'a' },
        });
        expectTypeOf(await notifications.show({ title: 'Lunch' })).toEqualTypeOf<{ id: string }>();
        expectTypeOf(await commands.execute('unlock')).toEqualTypeOf<void>();
      },
    );

    it(
      'does not compile for a command that is not in CommandMap, or with wrong args',
      async () => {
        gateway.request.mockResolvedValue({ ok: true });
        await commands.execute(
          // @ts-expect-error -- no such command
          'notifications:shwo',
          { title: 'Lunch' },
        );
        await commands.execute(
          'notifications:show',
          // @ts-expect-error -- `title` is a string
          { title: 5 },
        );
        // @ts-expect-error -- `output` is required
        await commands.execute('outputs:refresh');
      },
    );
  },
);
