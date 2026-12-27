import {
  describe,
  expect,
  it,
} from 'vitest';
import { z } from '@/core/zod';
import {
  applyPatch,
  patchSchema,
} from './patch';
import type { PatchOf } from './patch';

const roomSchema = z.object({
  name: z.string().min(1),
  floor: z.number().int(),
  open: z.boolean().default(true),
  note: z.string().max(10)
    .optional(),
});

const roomPatchSchema = patchSchema(
  roomSchema,
  'name',
);

describe(
  'patchSchema',
  () => {
    it(
      'accepts a patch that names one field and adds nothing to it',
      () => {
        expect(roomPatchSchema.parse({ note: 'quiet' })).toEqual({ note: 'quiet' });
      },
    );

    it(
      'does not apply a default to a field the patch leaves out',
      () => {
        expect(roomPatchSchema.parse({ floor: 2 })).toEqual({ floor: 2 });
      },
    );

    it(
      'accepts an empty patch',
      () => {
        expect(roomPatchSchema.parse({})).toEqual({});
      },
    );

    it(
      'drops the key',
      () => {
        expect(roomPatchSchema.parse({
          name: 'other',
          floor: 2,
        })).toEqual({ floor: 2 });
      },
    );

    it(
      'accepts null for a field the entity does not require',
      () => {
        expect(roomPatchSchema.parse({
          note: null,
          open: null,
        })).toEqual({
          note: null,
          open: null,
        });
      },
    );

    it(
      'refuses null for a field the entity requires',
      () => {
        expect(roomPatchSchema.safeParse({ floor: null }).success).toBe(false);
      },
    );

    it(
      'still checks a value against the field\'s schema',
      () => {
        expect(roomPatchSchema.safeParse({ note: 'longer than ten characters' }).success).toBe(false);
        expect(roomPatchSchema.safeParse({ floor: 1.5 }).success).toBe(false);
      },
    );

    it(
      'types a patch from what a caller passes to the entity',
      () => {
        type RoomPatch = PatchOf<z.input<typeof roomSchema>, 'name'>;
        const patches: RoomPatch[] = [
          {},
          { floor: 1 },
          {
            note: null,
            open: null,
          },
          // @ts-expect-error a field the entity requires cannot be removed
          { floor: null },
          // @ts-expect-error the key is not part of a patch
          { name: 'other' },
        ];
        expect(patches).toHaveLength(5);
      },
    );
  },
);

describe(
  'patchSchema annotations',
  () => {
    const annotated = patchSchema(
      z.object({
        name: z.string(),
        inside: z.boolean().meta({ title: 'Inside' })
          .default(true),
        outside: z.boolean().default(true)
          .meta({ title: 'Outside' }),
      }),
      'name',
    );

    it(
      'keeps a field\'s annotations wherever they were put relative to its default',
      () => {
        const { properties } = z.toJSONSchema(
          annotated,
          { io: 'input' },
        ) as { properties: Record<string, { anyOf: Record<string, unknown>[] }> };
        expect(properties['inside']?.anyOf[0]).toEqual({
          type: 'boolean',
          title: 'Inside',
        });
        expect(properties['outside']?.anyOf[0]).toEqual({
          type: 'boolean',
          title: 'Outside',
        });
      },
    );
  },
);

describe(
  'applyPatch',
  () => {
    const room = {
      name: 'attic',
      floor: 3,
      open: false,
      note: 'quiet',
    };

    it(
      'keeps what the patch leaves out',
      () => {
        expect(applyPatch(
          room,
          { floor: 4 },
        )).toEqual({
          name: 'attic',
          floor: 4,
          open: false,
          note: 'quiet',
        });
      },
    );

    it(
      'removes a key the patch sets to null',
      () => {
        expect(applyPatch(
          room,
          { note: null },
        )).toEqual({
          name: 'attic',
          floor: 3,
          open: false,
        });
      },
    );

    it(
      'removes a key the patch holds as undefined',
      () => {
        expect(Object.keys(applyPatch(
          room,
          { note: undefined },
        ))).toEqual([
          'name',
          'floor',
          'open',
        ]);
      },
    );

    it(
      'does not change what it was given',
      () => {
        applyPatch(
          room,
          { note: null },
        );
        expect(room.note).toBe('quiet');
      },
    );

    it(
      'lets the entity schema fill a removed field that has a default',
      () => {
        expect(roomSchema.parse(applyPatch(
          room,
          roomPatchSchema.parse({ open: null }),
        ))).toEqual({
          name: 'attic',
          floor: 3,
          open: true,
          note: 'quiet',
        });
      },
    );
  },
);
