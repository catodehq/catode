import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { setTimeoutAt } from './setTimeoutAt';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = 1_700_000_000_000;

describe(
  'setTimeoutAt',
  () => {
    beforeEach(() => {
      vi.useFakeTimers({ now: NOW });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it(
      'calls back at the time and not before',
      () => {
        const callback = vi.fn();
        setTimeoutAt(
          NOW + 500,
          callback,
        );
        vi.advanceTimersByTime(499);
        expect(callback).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(callback).toHaveBeenCalledOnce();
      },
    );

    it(
      'calls back once at a time further away than the longest timer of Node.js',
      () => {
        const warning = vi.fn();
        process.on(
          'warning',
          warning,
        );
        const callback = vi.fn();
        setTimeoutAt(
          NOW + 400 * DAY_MS,
          callback,
        );
        vi.advanceTimersByTime(400 * DAY_MS - 1);
        expect(callback).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(callback).toHaveBeenCalledOnce();
        expect(Date.now()).toBe(NOW + 400 * DAY_MS);
        process.off(
          'warning',
          warning,
        );
        expect(warning).not.toHaveBeenCalled();
      },
    );

    it(
      'calls back at exactly the longest timer',
      () => {
        const callback = vi.fn();
        setTimeoutAt(
          NOW + 2 ** 31 - 1,
          callback,
        );
        vi.advanceTimersByTime(2 ** 31 - 2);
        expect(callback).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(callback).toHaveBeenCalledOnce();
      },
    );

    it(
      'calls back on the next turn for a time that has passed',
      () => {
        const callback = vi.fn();
        setTimeoutAt(
          NOW - 1000,
          callback,
        );
        expect(callback).not.toHaveBeenCalled();
        vi.advanceTimersByTime(0);
        expect(callback).toHaveBeenCalledOnce();
      },
    );

    it(
      'is cancelled by the returned function, also after the first wait',
      () => {
        const callback = vi.fn();
        const cancel = setTimeoutAt(
          NOW + 60 * DAY_MS,
          callback,
        );
        vi.advanceTimersByTime(30 * DAY_MS);
        cancel();
        vi.advanceTimersByTime(60 * DAY_MS);
        expect(callback).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
      },
    );
  },
);
