import * as chrono from 'chrono-node/en';
import parseDuration from 'parse-duration';
import { z } from 'zod';
import {
  NAME_MAX_LENGTH,
  NAME_PATTERN,
  NAME_PATTERN_SOURCE,
  NAME_RULE,
} from '@/core/name';
import { REFERENCE_KEYWORD } from '@/core/reference';
import { createError } from '@/lib/errors';

export {
  durationMs,
  intervalSchema,
} from './interval';

/**
 * The schema of a name that is a key: lower-case letters and digits in groups joined
 * by single dashes. `what` begins the message a refused value gets: 'channel name'.
 */
export const nameSchema = (
  what: string,
  maxLength = NAME_MAX_LENGTH,
) => z
  .string()
  .min(1)
  .max(maxLength)
  .regex(
    NAME_PATTERN,
    `${what} must be ${NAME_RULE}`,
  );

export const channelNameSchema = nameSchema('channel name');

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
    new RegExp(`^(?:${NAME_PATTERN_SOURCE}:)?${NAME_PATTERN_SOURCE}$`),
    'channel must be a channel name, or `<plugin>:<name>` for a channel a plugin provides',
  )
  .meta({ [REFERENCE_KEYWORD]: 'channels' });

/** A name, or `flash:<name>` for the flash an output carries. */
export const outputNameSchema = z
  .string()
  .min(1)
  .max(NAME_MAX_LENGTH + 'flash:'.length)
  .regex(
    new RegExp(`^(?:flash:)?${NAME_PATTERN_SOURCE}$`),
    `output name must be ${NAME_RULE}, or \`flash:\` followed by such a name`,
  );

export const layoutNameSchema = nameSchema('layout name');

/** Where a rectangle starts, in percent of what it is placed in. */
export const percentPositionSchema = z.number().min(0).max(100);

/** How far a rectangle reaches, in percent of what it is placed in. */
export const percentSizeSchema = z.number().min(1).max(100);

export const areaNameSchema = nameSchema('area name');

/** Identifies a renderer process instance, not an output. */
export const rendererNameSchema = nameSchema('renderer name');

export const variablesSchema = z.record(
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
        kind: 'invalid',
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
        kind: 'invalid',
        name: 'InvalidUntilError',
        component: 'schema',
        message: `Invalid until: '${input.until}'`,
        metadata: { until: input.until },
      });
    }
    const delta = parsed.getTime() - now;
    if (delta <= 0) {
      throw createError({
        kind: 'invalid',
        name: 'UntilInPastError',
        component: 'schema',
        message: `until '${input.until}' resolves to the past`,
        metadata: { until: input.until },
      });
    }
    return delta;
  }
  throw createError({
    kind: 'invalid',
    name: 'MissingDelayInputError',
    component: 'schema',
    message: 'resolveDelayMs requires either `duration` or `until`',
  });
}
