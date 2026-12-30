import {
  describe,
  expect,
  it,
} from 'vitest';
import { z } from '@/core/zod';
import { keyArgument } from './actions';

describe(
  'keyArgument',
  () => {
    it(
      'is the argument named like the key when the command has it',
      () => {
        expect(keyArgument(
          z.object({ name: z.string() }),
          'name',
        )).toBe('name');
        expect(keyArgument(
          z.object({
            name: z.string(),
            minutes: z.number().default(10),
            note: z.string().optional(),
          }),
          'name',
        )).toBe('name');
      },
    );

    it(
      'is the only argument the command requires when none is named like the key',
      () => {
        expect(keyArgument(
          z.object({ desk: z.string() }),
          'name',
        )).toBe('desk');
        expect(keyArgument(
          z.object({
            note: z.string().optional(),
            desk: z.string(),
            loud: z.boolean().default(false),
          }),
          'name',
        )).toBe('desk');
      },
    );

    it(
      'is none when the command requires an argument besides the one named like the key',
      () => {
        expect(keyArgument(
          z.object({
            name: z.string(),
            date: z.string(),
          }),
          'name',
        )).toBeUndefined();
        expect(keyArgument(
          z.object({
            name: z.string().optional(),
            desk: z.string(),
          }),
          'name',
        )).toBeUndefined();
      },
    );

    it(
      'is none when no argument is named like the key and the command requires two, or none',
      () => {
        expect(keyArgument(
          z.object({
            desk: z.string(),
            floor: z.string(),
          }),
          'name',
        )).toBeUndefined();
        expect(keyArgument(
          z.object({ desk: z.string().optional() }),
          'name',
        )).toBeUndefined();
        expect(keyArgument(
          z.object({}),
          'name',
        )).toBeUndefined();
      },
    );

    it(
      'is none for arguments that are not an object',
      () => {
        expect(keyArgument(
          z.string(),
          'name',
        )).toBeUndefined();
      },
    );
  },
);
