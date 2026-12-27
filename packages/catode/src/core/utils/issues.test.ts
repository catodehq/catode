import {
  describe,
  expect,
  it,
} from 'vitest';
import { z } from '@/core/zod';
import {
  describeIssues,
  issueMessage,
} from './index';

const roomSchema = z.object({
  name: z.string().min(2),
  floor: z.number(),
  tags: z.record(
    z.string().regex(
      /^[a-z]+$/,
      'a tag is lower-case letters',
    ),
    z.string(),
  ),
});

const issuesOf = (value: unknown) => roomSchema.safeParse(value).error?.issues ?? [];

describe(
  'issueMessage',
  () => {
    it(
      'says Required for a required field that is not there',
      () => {
        expect(issuesOf({}).map(issueMessage)).toEqual([
          'Required',
          'Required',
          'Required',
        ]);
      },
    );

    it(
      'keeps Zod\'s message for a value of the wrong type',
      () => {
        const [issue] = issuesOf({
          name: 'attic',
          floor: 'three',
          tags: {},
        });
        expect(issue === undefined ? '' : issueMessage(issue)).toBe('Invalid input: expected number, received string');
      },
    );

    it(
      'says what the key\'s schema said for a record key that fails it',
      () => {
        const [issue] = issuesOf({
          name: 'attic',
          floor: 3,
          tags: { 'Bad Tag': 'x' },
        });
        expect(issue === undefined ? '' : issueMessage(issue)).toBe('a tag is lower-case letters');
      },
    );
  },
);

describe(
  'describeIssues',
  () => {
    it(
      'is one line with each field and what is wrong with it',
      () => {
        const result = roomSchema.safeParse({
          name: 'a',
          tags: {},
        });
        expect(result.error === undefined ? '' : describeIssues(result.error)).toBe('name: Too small: expected string to have >=2 characters; floor: Required');
      },
    );
  },
);
