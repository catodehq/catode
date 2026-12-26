import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { exitAfter } from './exitAfter';

describe(
  'exitAfter',
  () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it(
      'ends the process once the deadline passes, without keeping it alive until then',
      () => {
        vi.useFakeTimers();
        const exit = vi.spyOn(
          process,
          'exit',
        ).mockImplementation(() => undefined as never);
        const setTimeoutSpy = vi.spyOn(
          globalThis,
          'setTimeout',
        );
        const onStuck = vi.fn();

        exitAfter(
          5000,
          onStuck,
        );

        expect(setTimeoutSpy.mock.results[0]?.value).toMatchObject({ hasRef: expect.any(Function) as unknown });
        expect((setTimeoutSpy.mock.results[0]?.value as NodeJS.Timeout).hasRef()).toBe(false);
        vi.advanceTimersByTime(4999);
        expect(exit).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(onStuck).toHaveBeenCalledOnce();
        expect(exit).toHaveBeenCalledOnce();
      },
    );
  },
);
