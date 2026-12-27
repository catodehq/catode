import {
  describe,
  expect,
  it,
} from 'vitest';
import { z } from '@/core/zod';

const roomSchema = z.object({
  name: z.string(),
  floor: z.number(),
  owner: z.string({ error: 'a room has an owner' }),
});

const messagesOf = (value: unknown): string[] => (roomSchema.safeParse(value).error?.issues ?? []).map((issue) => issue.message);

describe(
  'the message of a schema issue',
  () => {
    it(
      'is Required for a required value that is not there',
      () => {
        expect(messagesOf({ owner: 'max' })).toEqual([
          'Required',
          'Required',
        ]);
        expect(z.string().safeParse(undefined).error?.issues[0]?.message).toBe('Required');
      },
    );

    it(
      'is Zod\'s own for a value of the wrong type',
      () => {
        expect(messagesOf({
          name: 'attic',
          floor: 'three',
          owner: 'max',
        })).toEqual(['Invalid input: expected number, received string']);
        expect(messagesOf({
          name: null,
          floor: 3,
          owner: 'max',
        })).toEqual(['Invalid input: expected string, received null']);
      },
    );

    it(
      'is the schema\'s own when it states one',
      () => {
        expect(messagesOf({
          name: 'attic',
          floor: 3,
        })).toEqual(['a room has an owner']);
      },
    );
  },
);
