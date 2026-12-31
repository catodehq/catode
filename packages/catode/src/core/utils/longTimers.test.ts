import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  setIntervalEvery,
  setTimeoutAt,
} from './longTimers';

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

describe(
  'setIntervalEvery',
  () => {
    beforeEach(() => {
      vi.useFakeTimers({ now: NOW });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it(
      'calls back once per interval, the first time after one interval',
      () => {
        const callback = vi.fn();
        setIntervalEvery(
          1000,
          callback,
        );
        vi.advanceTimersByTime(999);
        expect(callback).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(callback).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(3000);
        expect(callback).toHaveBeenCalledTimes(4);
      },
    );

    it(
      'calls back once per interval when the interval is longer than the longest timer of Node.js',
      () => {
        const callback = vi.fn();
        setIntervalEvery(
          30 * DAY_MS,
          callback,
        );
        vi.advanceTimersByTime(30 * DAY_MS - 1);
        expect(callback).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(callback).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(90 * DAY_MS);
        expect(callback).toHaveBeenCalledTimes(4);
      },
    );

    it(
      'goes on after a callback that throws',
      () => {
        const callback = vi.fn().mockImplementationOnce(() => {
          throw new Error('failed once');
        });
        setIntervalEvery(
          1000,
          callback,
        );
        expect(() => vi.advanceTimersByTime(1000)).toThrow('failed once');
        vi.advanceTimersByTime(1000);
        expect(callback).toHaveBeenCalledTimes(2);
      },
    );

    it(
      'is stopped by the returned function, also from inside the callback',
      () => {
        const stop = setIntervalEvery(
          1000,
          () => {
            calls += 1;
            if (calls === 2) {
              stop();
            }
          },
        );
        let calls = 0;
        vi.advanceTimersByTime(10_000);
        expect(calls).toBe(2);
        expect(vi.getTimerCount()).toBe(0);
      },
    );
  },
);
