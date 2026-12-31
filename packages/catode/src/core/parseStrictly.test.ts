import {
  describe,
  expect,
  it,
} from 'vitest';
import { describeIssues } from '@/core/utils';
import { z } from '@/core/zod';
import { parseStrictly } from './parseStrictly';

const failure = (
  schema: z.ZodType,
  input: unknown,
): string => {
  const result = parseStrictly(
    schema,
    input,
  );
  return result.success ? 'accepted' : describeIssues(result.error);
};

describe(
  'parseStrictly',
  () => {
    const restart = z.object({ service: z.string().optional() });

    it(
      'returns what the schema parsed when every key is declared',
      () => {
        const schema = z.object({
          name: z.string(),
          enabled: z.boolean().default(true),
        });
        expect(parseStrictly(
          schema,
          { name: 'a' },
        )).toEqual({
          success: true,
          data: {
            name: 'a',
            enabled: true,
          },
        });
      },
    );

    it(
      'refuses a key the schema does not declare, and names it',
      () => {
        expect(failure(
          restart,
          { servic: 'webui' },
        )).toBe('Unknown key: \'servic\'');
        expect(failure(
          restart,
          {
            webui: true,
            all: false,
          },
        )).toBe('Unknown keys: \'webui\', \'all\'');
      },
    );

    it(
      'reports the issue as Zod reports the keys of a strict object',
      () => {
        const result = parseStrictly(
          restart,
          { servic: 'webui' },
        );
        expect(result.success).toBe(false);
        expect(result.error?.issues).toMatchObject([
          {
            code: 'unrecognized_keys',
            keys: ['servic'],
            path: [],
          },
        ]);
      },
    );

    it(
      'finds a dropped key inside a nested object and inside a list, with its path',
      () => {
        const schema = z.object({
          name: z.string(),
          patch: z.object({ description: z.string().optional() }),
          steps: z.array(z.object({ run: z.string() })),
        });
        expect(failure(
          schema,
          {
            name: 'a',
            patch: { descripton: 'x' },
            steps: [
              { run: 'a' },
              {
                run: 'b',
                extra: 1,
              },
            ],
          },
        )).toBe('patch: Unknown key: \'descripton\'; steps.1: Unknown key: \'extra\'');
      },
    );

    it(
      'leaves the schema\'s own failures as they are',
      () => {
        expect(failure(
          z.object({ name: z.string() }),
          { nam: 'a' },
        )).toBe('name: Required');
      },
    );

    it(
      'accepts any key where the schema takes any: a record, a loose object, an unknown value',
      () => {
        const schema = z.object({
          variables: z.record(
            z.string(),
            z.unknown(),
          ),
          loose: z.looseObject({ known: z.string() }),
          anything: z.unknown(),
        });
        expect(failure(
          schema,
          {
            variables: { room: 'a' },
            loose: {
              known: 'a',
              other: 1,
            },
            anything: { whatever: [{ a: 1 }] },
          },
        )).toBe('accepted');
      },
    );

    it(
      'treats a key given as undefined as not given',
      () => {
        expect(failure(
          restart,
          {
            service: undefined,
            servic: undefined,
          },
        )).toBe('accepted');
      },
    );

    it(
      'keeps null, which a patch uses to remove a field',
      () => {
        expect(failure(
          z.object({ description: z.string().nullable().optional() }),
          { description: null },
        )).toBe('accepted');
      },
    );

    it(
      'checks an object that passed through a refinement',
      () => {
        const schema = z.object({
          duration: z.string().optional(),
          until: z.string().optional(),
        }).refine((value) => !(value.duration !== undefined && value.until !== undefined));
        expect(failure(
          schema,
          { durration: '1m' },
        )).toBe('Unknown key: \'durration\'');
      },
    );
  },
);
