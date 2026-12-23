import * as chrono from 'chrono-node/en';
import parseDuration from 'parse-duration';
import { z } from 'zod';
import { REFERENCE_KEYWORD } from '@/core/reference';
import { createError } from '@/lib/errors';

const NAME_MAX_LENGTH = 256;

export const channelNameSchema = z
  .string()
  .min(1)
  .max(NAME_MAX_LENGTH)
  .regex(
    /^[a-zA-Z0-9](?:[a-zA-Z0-9_-]*[a-zA-Z0-9])?$/,
    'channel name must be alphanumeric, optionally with `-` or `_` in the middle',
  );

/**
 * Names any displayable channel: a bare name, or `<plugin>:<name>` for one a plugin
 * provides. As a setting it must name an existing channel when it is set, and the
 * web UI offers a channel picker for it.
 */
export const channelRefSchema = z
  .string()
  .min(1)
  .max(NAME_MAX_LENGTH * 2 + 1)
  .regex(
    /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9_-]*[a-zA-Z0-9])?:)?[a-zA-Z0-9](?:[a-zA-Z0-9_-]*[a-zA-Z0-9])?$/,
    'channel must be a channel name, or `<plugin>:<name>` for a channel a plugin provides',
  )
  .meta({ [REFERENCE_KEYWORD]: 'channels' });

/** Allows `:` in addition to channel-name chars — flash outputs use `flash:<base>`. */
export const outputNameSchema = z
  .string()
  .min(1)
  .max(NAME_MAX_LENGTH)
  .regex(
    /^[a-zA-Z0-9](?:[a-zA-Z0-9_:-]*[a-zA-Z0-9])?$/,
    'output name must be alphanumeric, with `-`, `_`, or `:` allowed in the middle',
  );

export const layoutNameSchema = z
  .string()
  .min(1)
  .max(NAME_MAX_LENGTH)
  .regex(
    /^[a-zA-Z0-9](?:[a-zA-Z0-9_-]*[a-zA-Z0-9])?$/,
    'layout name must be alphanumeric, with `-` or `_` allowed in the middle',
  );

export const areaNameSchema = z
  .string()
  .min(1)
  .max(NAME_MAX_LENGTH)
  .regex(
    /^[a-zA-Z0-9](?:[a-zA-Z0-9_-]*[a-zA-Z0-9])?$/,
    'area name must be alphanumeric, with `-` or `_` allowed in the middle',
  );

/** Identifies a renderer process instance, not an output. */
export const rendererNameSchema = z
  .string()
  .min(1)
  .max(NAME_MAX_LENGTH)
  .regex(
    /^[a-zA-Z0-9](?:[a-zA-Z0-9_-]*[a-zA-Z0-9])?$/,
    'renderer name must be alphanumeric, with `-` or `_` allowed in the middle',
  );

export const envSchema = z.record(
  z.string(),
  z.unknown(),
);

export const delayInputFields = {
  duration: z.string().min(1).optional(),
  until: z.string().min(1).optional(),
};

export type DelayInput = {
  duration?: string | undefined;
  until?: string | undefined;
};

/** Extends `shape` with `duration`/`until`; rejects if neither or both are set. */
export function withDelay<T extends z.ZodRawShape>(shape: T) {
  return z
    .object({
      ...shape,
      ...delayInputFields,
    })
    .refine(
      (value) => {
        const {
          duration,
          until,
        } = value as DelayInput;
        return (duration != null) !== (until != null);
      },
      { message: 'Provide exactly one of `duration` or `until`' },
    );
}

/** Like `withDelay` but accepts neither field (no scheduled action). Still rejects both. */
export function withOptionalDelay<T extends z.ZodRawShape>(shape: T) {
  return z
    .object({
      ...shape,
      ...delayInputFields,
    })
    .refine(
      (value) => {
        const {
          duration,
          until,
        } = value as DelayInput;
        return !(duration != null && until != null);
      },
      { message: 'Provide at most one of `duration` or `until`' },
    );
}

/** `forwardDate: true` so a past wall-clock `until` rolls to the next occurrence. */
export function resolveDelayMs(
  input: DelayInput,
  now: number = Date.now(),
): number {
  if (input.duration != null) {
    const parsed = parseDuration(input.duration);
    if (parsed == null || !Number.isFinite(parsed) || parsed <= 0) {
      throw createError({
        name: 'InvalidDurationError',
        component: 'schema',
        message: `Invalid duration: '${input.duration}'`,
        metadata: { duration: input.duration },
      });
    }
    return Math.round(parsed);
  }
  if (input.until != null) {
    const parsed = chrono.parseDate(
      input.until,
      new Date(now),
      { forwardDate: true },
    );
    if (parsed == null) {
      throw createError({
        name: 'InvalidUntilError',
        component: 'schema',
        message: `Invalid until: '${input.until}'`,
        metadata: { until: input.until },
      });
    }
    const delta = parsed.getTime() - now;
    if (delta <= 0) {
      throw createError({
        name: 'UntilInPastError',
        component: 'schema',
        message: `until '${input.until}' resolves to the past`,
        metadata: { until: input.until },
      });
    }
    return delta;
  }
  throw createError({
    name: 'MissingDelayInputError',
    component: 'schema',
    message: 'resolveDelayMs requires either `duration` or `until`',
  });
}
