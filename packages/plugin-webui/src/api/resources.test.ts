import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { commands } from '@/api/resources';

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
        await expect(commands.execute({ 'notifications:show': { title: 'Lunch' } })).resolves.toEqual({ id: 'a' });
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
        await expect(commands.execute({ unlock: {} })).resolves.toBeUndefined();
      },
    );
  },
);
