import {
  describe,
  expect,
  it,
} from 'vitest';
import {
  resolveDelayMs,
  withDelay,
  withOptionalDelay,
} from './index';

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

describe(
  'resolveDelayMs',
  () => {
    describe(
      'duration',
      () => {
        it(
          'parses single-unit forms',
          () => {
            expect(resolveDelayMs({ duration: '1h' })).toBe(HOUR_MS);
            expect(resolveDelayMs({ duration: '90s' })).toBe(90_000);
            expect(resolveDelayMs({ duration: '500ms' })).toBe(500);
          },
        );

        it(
          'parses compound forms',
          () => {
            expect(resolveDelayMs({ duration: '2h 30min' })).toBe(2 * HOUR_MS + 30 * MINUTE_MS);
            expect(resolveDelayMs({ duration: '1h 30m 15s' })).toBe(HOUR_MS + 30 * MINUTE_MS + 15_000);
          },
        );

        it(
          'parses fractional forms',
          () => {
            expect(resolveDelayMs({ duration: '1.5h' })).toBe(1.5 * HOUR_MS);
          },
        );

        it(
          'throws on empty / unparseable strings',
          () => {
            expect(() => resolveDelayMs({ duration: 'abc' })).toThrow(/Invalid duration/);
            expect(() => resolveDelayMs({ duration: '0s' })).toThrow(/Invalid duration/);
          },
        );

        it(
          'throws on non-positive durations',
          () => {
            expect(() => resolveDelayMs({ duration: '-1h' })).toThrow(/Invalid duration/);
          },
        );
      },
    );

    describe(
      'until',
      () => {
        it(
          'resolves a future wall-clock time to the delta',
          () => {
            const now = new Date(
              2026,
              4,
              20,
              14,
              0,
              0,
              0,
            ).getTime();
            expect(resolveDelayMs(
              { until: '16:00' },
              now,
            )).toBe(2 * HOUR_MS);
          },
        );

        it(
          'rolls a past wall-clock time forward to the next occurrence',
          () => {
            const now = new Date(
              2026,
              4,
              20,
              17,
              0,
              0,
              0,
            ).getTime();
            expect(resolveDelayMs(
              { until: '16:00' },
              now,
            )).toBe(23 * HOUR_MS);
          },
        );

        it(
          'parses 12-hour clock with am/pm',
          () => {
            const now = new Date(
              2026,
              4,
              20,
              14,
              0,
              0,
              0,
            ).getTime();
            expect(resolveDelayMs(
              { until: '5:10pm' },
              now,
            )).toBe(3 * HOUR_MS + 10 * MINUTE_MS);
          },
        );

        it(
          'parses "noon"',
          () => {
            const now = new Date(
              2026,
              4,
              20,
              9,
              0,
              0,
              0,
            ).getTime();
            expect(resolveDelayMs(
              { until: 'noon' },
              now,
            )).toBe(3 * HOUR_MS);
          },
        );

        it(
          'parses "midnight" and rolls forward when current time is after midnight',
          () => {
            const now = new Date(
              2026,
              4,
              20,
              23,
              0,
              0,
              0,
            ).getTime();
            expect(resolveDelayMs(
              { until: 'midnight' },
              now,
            )).toBe(HOUR_MS);
          },
        );

        it(
          'parses an explicit date + time',
          () => {
            const now = new Date(
              2026,
              4,
              20,
              10,
              0,
              0,
              0,
            ).getTime();
            const expected = new Date(
              2026,
              4,
              21,
              9,
              0,
              0,
              0,
            ).getTime() - now;
            expect(resolveDelayMs(
              { until: 'tomorrow 9am' },
              now,
            )).toBe(expected);
          },
        );

        it(
          'throws on unparseable strings',
          () => {
            expect(() => resolveDelayMs({ until: 'not a real time' })).toThrow(/Invalid until/);
          },
        );
      },
    );

    it(
      'throws when neither duration nor until is provided',
      () => {
        expect(() => resolveDelayMs({})).toThrow(/requires either/);
      },
    );
  },
);

describe(
  'withDelay',
  () => {
    const schema = withDelay({});

    it(
      'accepts a single duration field',
      () => {
        expect(schema.safeParse({ duration: '5s' }).success).toBe(true);
      },
    );

    it(
      'accepts a single until field',
      () => {
        expect(schema.safeParse({ until: '5pm' }).success).toBe(true);
      },
    );

    it(
      'rejects payloads with both fields',
      () => {
        const result = schema.safeParse({
          duration: '5s',
          until: '5pm',
        });
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.error.issues[0]?.message).toMatch(/exactly one/);
        }
      },
    );

    it(
      'rejects payloads with neither field',
      () => {
        const result = schema.safeParse({});
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.error.issues[0]?.message).toMatch(/exactly one/);
        }
      },
    );

    it(
      'rejects empty-string duration via the min(1) constraint',
      () => {
        expect(schema.safeParse({ duration: '' }).success).toBe(false);
      },
    );
  },
);

describe(
  'withOptionalDelay',
  () => {
    const schema = withOptionalDelay({});

    it(
      'accepts a payload with neither field',
      () => {
        expect(schema.safeParse({}).success).toBe(true);
      },
    );

    it(
      'accepts a single duration field',
      () => {
        expect(schema.safeParse({ duration: '5s' }).success).toBe(true);
      },
    );

    it(
      'accepts a single until field',
      () => {
        expect(schema.safeParse({ until: '5pm' }).success).toBe(true);
      },
    );

    it(
      'rejects payloads with both fields',
      () => {
        const result = schema.safeParse({
          duration: '5s',
          until: '5pm',
        });
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.error.issues[0]?.message).toMatch(/at most one/);
        }
      },
    );
  },
);
