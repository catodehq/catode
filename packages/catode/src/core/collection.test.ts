import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createCommand } from '@/core/command';
import { createTestHarness } from '@/core/testing';
import type { TestHarness } from '@/core/testing';
import { z } from '@/core/zod';
import { nameSchema } from '@/schemas';
import { defineCollection } from './collection';
import type {
  CollectionAdditions,
  CollectionCommands,
  CollectionEvents,
} from './collection';

const deskSchema = z.object({
  name: nameSchema('desk name'),
  title: z.string().min(1),
  open: z.boolean().default(true),
  note: z.string().optional(),
});

type Desk = z.infer<typeof deskSchema>;

const desks = defineCollection({
  name: 'desks',
  noun: 'desk',
  key: 'name',
  schema: deskSchema,
  description: 'Desks that numbers are called to',
  page: {
    label: 'Desks',
    icon: 'desk',
    text: 'title',
  },
});

const lockers = defineCollection({
  name: 'lockers',
  noun: 'locker',
  key: 'name',
  schema: z.object({
    name: nameSchema('locker name'),
    desk: z.string().optional(),
  }),
  forceDelete: true,
  computed: { free: 'lockers:free' },
});

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap extends CollectionEvents<typeof desks>, CollectionEvents<typeof lockers> {}
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap extends CollectionCommands<typeof desks>, CollectionCommands<typeof lockers> {}
}

describe(
  'defineCollection',
  () => {
    let harness: TestHarness;

    beforeEach(async () => {
      harness = await createTestHarness({ prefix: 'catode-collection-' });
    });

    afterEach(async () => {
      await harness.cleanup();
    });

    const register = (additions?: CollectionAdditions<Desk>) => desks.register(
      harness.pluginContextFor('queue'),
      additions,
    );

    const create = (desk: z.input<typeof deskSchema>) => harness.commands.execute(
      'desks:create',
      desk,
    );

    it(
      'describes the resource with its slice, key and commands',
      () => {
        expect(desks.resource).toMatchObject({
          name: 'desks',
          slice: 'desks',
          key: 'name',
          description: 'Desks that numbers are called to',
          commands: {
            create: 'desks:create',
            update: 'desks:update',
            delete: 'desks:delete',
          },
          page: {
            label: 'Desks',
            noun: 'desk',
            icon: 'desk',
            text: 'title',
          },
        });
        expect(desks.resource).not.toHaveProperty('forceDelete');
        expect(lockers.resource).toMatchObject({
          forceDelete: true,
          computed: { free: 'lockers:free' },
        });
        expect(desks.resource).not.toHaveProperty('computed');
      },
    );

    it(
      'creates, changes and deletes an entry, with one event each',
      async () => {
        const { slice } = register();
        const events: string[] = [];
        harness.bus.on(
          'desks:created',
          ({ name }) => {
            events.push(`created ${name}`);
          },
        );
        harness.bus.on(
          'desks:updated',
          ({ title }) => {
            events.push(`updated ${title}`);
          },
        );
        harness.bus.on(
          'desks:deleted',
          ({ name }) => {
            events.push(`deleted ${name}`);
          },
        );

        await create({
          name: 'desk-1',
          title: 'Desk 1',
        });
        expect(slice.get()).toEqual({
          'desk-1': {
            name: 'desk-1',
            title: 'Desk 1',
            open: true,
          },
        });

        await harness.commands.execute(
          'desks:update',
          {
            name: 'desk-1',
            patch: {
              title: 'Front desk',
              open: false,
            },
          },
        );
        expect(slice.get()['desk-1']).toEqual({
          name: 'desk-1',
          title: 'Front desk',
          open: false,
        });

        await harness.commands.execute(
          'desks:delete',
          { name: 'desk-1' },
        );
        expect(slice.get()).toEqual({});
        expect(events).toEqual([
          'created desk-1',
          'updated Front desk',
          'deleted desk-1',
        ]);
      },
    );

    it(
      'changes only the fields a patch names, and puts a default back for null',
      async () => {
        const { slice } = register();
        await create({
          name: 'desk-1',
          title: 'Desk 1',
          open: false,
          note: 'by the door',
        });
        await harness.commands.execute(
          'desks:update',
          {
            name: 'desk-1',
            patch: { title: 'Front desk' },
          },
        );
        expect(slice.get()['desk-1']).toEqual({
          name: 'desk-1',
          title: 'Front desk',
          open: false,
          note: 'by the door',
        });
        await harness.commands.execute(
          'desks:update',
          {
            name: 'desk-1',
            patch: {
              open: null,
              note: null,
            },
          },
        );
        expect(slice.get()['desk-1']).toEqual({
          name: 'desk-1',
          title: 'Front desk',
          open: true,
        });
      },
    );

    it(
      'refuses a second entry with the same key as a conflict named after the noun',
      async () => {
        register();
        await create({
          name: 'desk-1',
          title: 'Desk 1',
        });
        await expect(create({
          name: 'desk-1',
          title: 'Another',
        })).rejects.toMatchObject({
          name: 'DeskAlreadyExistsError',
          kind: 'conflict',
          component: 'plugin:queue',
          message: expect.stringContaining('Desk \'desk-1\' already exists') as string,
          metadata: { name: 'desk-1' },
        });
      },
    );

    it(
      'refuses to change, delete or require an entry that is not there, as not found',
      async () => {
        const collection = register();
        const notFound = {
          name: 'DeskNotFoundError',
          kind: 'not-found',
          metadata: { name: 'desk-9' },
        };
        await expect(harness.commands.execute(
          'desks:update',
          {
            name: 'desk-9',
            patch: {},
          },
        )).rejects.toMatchObject(notFound);
        await expect(harness.commands.execute(
          'desks:delete',
          { name: 'desk-9' },
        )).rejects.toMatchObject(notFound);
        expect(() => collection.require('desk-9')).toThrow(/Desk 'desk-9' not found/);
        expect(collection.get('desk-9')).toBeUndefined();
      },
    );

    it(
      'asks beforeSave with the new entry and the stored one, and stores nothing when it throws',
      async () => {
        const seen: Array<[string, string | undefined]> = [];
        const { slice } = register({
          beforeSave: (
            next,
            previous,
          ) => {
            seen.push([
              next.title,
              previous?.title,
            ]);
            if (next.title === 'Closet') {
              throw new Error('not a desk');
            }
          },
        });
        await create({
          name: 'desk-1',
          title: 'Desk 1',
        });
        await harness.commands.execute(
          'desks:update',
          {
            name: 'desk-1',
            patch: { title: 'Front desk' },
          },
        );
        await expect(harness.commands.execute(
          'desks:update',
          {
            name: 'desk-1',
            patch: { title: 'Closet' },
          },
        )).rejects.toThrow('not a desk');
        await expect(create({
          name: 'desk-2',
          title: 'Closet',
        })).rejects.toThrow('not a desk');

        expect(seen).toEqual([
          [
            'Desk 1',
            undefined,
          ],
          [
            'Front desk',
            'Desk 1',
          ],
          [
            'Closet',
            'Front desk',
          ],
          [
            'Closet',
            undefined,
          ],
        ]);
        expect(Object.keys(slice.get())).toEqual(['desk-1']);
        expect(slice.get()['desk-1']?.title).toBe('Front desk');
      },
    );

    it(
      'asks beforeDelete with the stored entry, and keeps it when that throws',
      async () => {
        const { slice } = register({
          beforeDelete: (desk) => {
            if (desk.open) {
              throw new Error('still open');
            }
          },
        });
        await create({
          name: 'desk-1',
          title: 'Desk 1',
        });
        await expect(harness.commands.execute(
          'desks:delete',
          { name: 'desk-1' },
        )).rejects.toThrow('still open');
        expect(slice.get()['desk-1']).toBeDefined();
      },
    );

    it(
      'with forceDelete, takes force on delete and runs past a guard with it',
      async () => {
        const { slice } = lockers.register(harness.pluginContextFor('lockers'));
        harness.commands.guard(
          'lockers:delete',
          () => 'it holds a coat',
        );
        await harness.commands.execute(
          'lockers:create',
          { name: 'locker-1' },
        );
        await expect(harness.commands.execute(
          'lockers:delete',
          { name: 'locker-1' },
        )).rejects.toMatchObject({ name: 'CommandRefusedError' });
        await harness.commands.execute(
          'lockers:delete',
          {
            name: 'locker-1',
            force: true,
          },
        );
        expect(slice.get()).toEqual({});
      },
    );

    it(
      'runs a further reducer case on its slice',
      async () => {
        register();
        const { slice } = lockers.register(
          harness.pluginContextFor('lockers'),
          {
            reducer: {
              'desks:deleted': (
                state,
                { name },
              ) => {
                for (const locker of Object.values(state)) {
                  if (locker.desk === name) {
                    delete locker.desk;
                  }
                }
              },
            },
          },
        );
        await create({
          name: 'desk-1',
          title: 'Desk 1',
        });
        await harness.commands.execute(
          'lockers:create',
          {
            name: 'locker-1',
            desk: 'desk-1',
          },
        );
        await harness.commands.execute(
          'desks:delete',
          { name: 'desk-1' },
        );
        expect(slice.get()).toEqual({ 'locker-1': { name: 'locker-1' } });
      },
    );

    it(
      'refuses a reducer case for one of its own events',
      () => {
        expect(() => desks.register(
          harness.pluginContextFor('queue'),
          { reducer: { 'desks:updated': () => undefined } },
        )).toThrow(/has a reducer case for 'desks:updated', which is one of its own events/);
      },
    );

    it(
      'without forceDelete, refuses force as an unknown argument',
      async () => {
        register();
        await create({
          name: 'desk-1',
          title: 'Desk 1',
        });
        await expect(harness.commands.execute({
          'desks:delete': {
            name: 'desk-1',
            force: true,
          },
        })).rejects.toMatchObject({ name: 'InvalidCommandArgsError' });
      },
    );

    it(
      'types the commands from the schema',
      () => {
        // @ts-expect-error -- the key cannot be patched
        createCommand(
          'desks:update',
          {
            name: 'desk-1',
            patch: { name: 'desk-2' },
          },
        );
        // @ts-expect-error -- a required field cannot be removed
        createCommand(
          'desks:update',
          {
            name: 'desk-1',
            patch: { title: null },
          },
        );
        // @ts-expect-error -- a desk needs a title
        createCommand(
          'desks:create',
          { name: 'desk-1' },
        );
        // @ts-expect-error -- force exists only with forceDelete
        createCommand(
          'desks:delete',
          {
            name: 'desk-1',
            force: true,
          },
        );
        createCommand(
          'lockers:delete',
          {
            name: 'locker-1',
            force: true,
          },
        );
      },
    );

    it(
      'takes only a field that holds text as the key',
      () => {
        defineCollection({
          name: 'flags',
          noun: 'flag',
          // @ts-expect-error -- `open` is a boolean
          key: 'open',
          schema: deskSchema,
        });
      },
    );
  },
);
