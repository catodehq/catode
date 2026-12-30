import type { Role } from '@/core/auth';
import {
  applyPatch,
  patchSchema,
} from '@/core/patch';
import type { PatchOf } from '@/core/patch';
import type { PluginContext } from '@/core/plugin';
import type {
  CollectionResource,
  ResourcePage,
} from '@/core/resource';
import { createReducer } from '@/core/storage';
import type {
  DeepReadonly,
  ReducerHandlers,
  SliceHandle,
  SliceMigration,
} from '@/core/storage';
import { z } from '@/core/zod';
import type {
  ZodObject,
  ZodType,
} from '@/core/zod';

export type CollectionOptions<
  Name extends string,
  S extends ZodObject,
  Key extends keyof z.input<S> & string,
  Force extends boolean,
> = {
  /** The name of the resource and of its slice, and what its commands and events begin with: `desks` gives `desks:create` and `desks:created`. */
  name: Name;
  /** One entry, in lower case: `desk`. Used in messages, in error names (`DeskNotFoundError`) and on the page. */
  noun: string;
  /** The field of the schema that identifies an entry. */
  key: Key;
  /** One entry as it is stored. Create takes it, update takes a patch of it. */
  schema: S;
  description?: string;
  /** The delete command takes `force: true` to run past its guards. */
  forceDelete?: Force;
  actions?: Record<string, string>;
  page?: Omit<ResourcePage, 'noun'>;
  readRole?: Role;
  initialState?: Record<string, z.output<S>>;
  version?: number;
  migrations?: Readonly<Record<number, SliceMigration>>;
};

/** What a plugin adds to its collection when it registers it. */
export type CollectionAdditions<Entry> = {
  /** Runs before an entry is stored and throws to refuse. `previous` is the stored entry, and `undefined` for a new one. */
  beforeSave?: (next: Entry, previous: DeepReadonly<Entry> | undefined) => void | Promise<void>;
  /** Runs before an entry is deleted and throws to refuse. */
  beforeDelete?: (existing: DeepReadonly<Entry>) => void | Promise<void>;
  /**
   * Further cases of the slice's reducer, for a change that is none of the three commands: an entry
   * that drops a reference when the thing it names is deleted. A case for one of the collection's
   * own three events is refused.
   */
  reducer?: ReducerHandlers<Record<string, Entry>>;
};

export type RegisteredCollection<Entry> = {
  slice: SliceHandle<Record<string, Entry>>;
  get: (key: string) => DeepReadonly<Entry> | undefined;
  /** The entry, or the collection's not-found error. */
  require: (key: string) => DeepReadonly<Entry>;
};

export type Collection<
  Name extends string,
  S extends ZodObject,
  Key extends keyof z.input<S> & string,
  Force extends boolean,
> = {
  readonly name: Name;
  readonly key: Key;
  readonly forceDelete: Force;
  readonly schema: S;
  readonly patchSchema: ZodType<PatchOf<z.input<S>, Key>, PatchOf<z.input<S>, Key>>;
  readonly resource: CollectionResource;
  /** Registers the slice and the three commands. Call it in `onRegister`. */
  register: (context: PluginContext, additions?: CollectionAdditions<z.output<S>>) => RegisteredCollection<z.output<S>>;
};

/** The `CommandMap` entries of a collection: `interface CommandMap extends CollectionCommands<typeof desks> {}`. */
export type CollectionCommands<C> = C extends Collection<infer Name, infer S, infer Key, infer Force>
  ? { [P in `${Name}:create`]: { args: z.input<S> } }
  & { [P in `${Name}:update`]: { args: Pick<z.input<S>, Key> & { patch: PatchOf<z.input<S>, Key> } } }
  & { [P in `${Name}:delete`]: { args: Pick<z.input<S>, Key> & (Force extends true ? { force?: boolean } : unknown) } }
  : never;

/** The `EventMap` entries of a collection: `interface EventMap extends CollectionEvents<typeof desks> {}`. */
export type CollectionEvents<C> = C extends Collection<infer Name, infer S, infer Key, boolean>
  ? { [P in `${Name}:created` | `${Name}:updated`]: z.output<S> }
  & { [P in `${Name}:deleted`]: Pick<z.output<S>, Key> }
  : never;

function pascalCase(words: string): string {
  return words
    .split(/[\s-]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}

function sentenceCase(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * A list of entries that people create, change and delete: one slice, the commands `<name>:create`,
 * `<name>:update` and `<name>:delete`, the events `<name>:created`, `<name>:updated` and
 * `<name>:deleted`, and the resource that gives it a REST route, a CLI verb and a page.
 */
export function defineCollection<
  const Name extends string,
  S extends ZodObject,
  Key extends keyof z.input<S> & string,
  Force extends boolean = false,
>(options: CollectionOptions<Name, S, Key, Force>): Collection<Name, S, Key, Force> {
  type Entry = z.output<S> & Record<string, unknown>;
  type State = Record<string, Entry>;

  const {
    name,
    noun,
    key,
    schema,
  } = options;
  const forceDelete = (options.forceDelete ?? false) as Force;
  const keySchema = (schema.shape as Record<string, ZodType>)[key] as ZodType<string>;
  const patch = patchSchema(
    schema,
    key,
  );
  const commands = {
    create: `${name}:create`,
    update: `${name}:update`,
    delete: `${name}:delete`,
  };
  const events = {
    created: `${name}:created`,
    updated: `${name}:updated`,
    deleted: `${name}:deleted`,
  };

  const resource: CollectionResource = {
    name,
    slice: name,
    key,
    keySchema,
    commands,
    ...(options.description === undefined ? {} : { description: options.description }),
    ...(forceDelete ? { forceDelete: true } : {}),
    ...(options.actions === undefined ? {} : { actions: options.actions }),
    ...(options.readRole === undefined ? {} : { readRole: options.readRole }),
    ...(options.page === undefined
      ? {}
      : {
          page: {
            ...options.page,
            noun,
          },
        }),
  };

  const register = (
    context: PluginContext,
    additions: CollectionAdditions<Entry> = {},
  ): RegisteredCollection<Entry> => {
    const taken = Object.values(events).find((event) => event in (additions.reducer ?? {}));
    if (taken !== undefined) {
      throw context.createError({
        name: 'CollectionReducerInvalidError',
        message: `Collection '${name}' has a reducer case for '${taken}', which is one of its own events`,
        metadata: {
          collection: name,
          event: taken,
        },
      });
    }
    const store = (
      state: State,
      entry: Entry,
    ): void => {
      state[entry[key] as string] = entry;
    };
    const slice = context.store.register<State>({
      name,
      initialState: (options.initialState ?? {}) as State,
      persistent: true,
      stateSchema: z.record(
        z.string(),
        schema,
      ) as ZodType<State>,
      ...(options.version === undefined ? {} : { version: options.version }),
      ...(options.migrations === undefined ? {} : { migrations: options.migrations }),
      reducer: createReducer<State>({
        ...additions.reducer,
        [events.created]: store,
        [events.updated]: store,
        [events.deleted]: (
          state: State,
          removed: Record<string, string>,
        ) => {
          delete state[removed[key] as string];
        },
      } as ReducerHandlers<State>),
    });

    const get = (id: string): DeepReadonly<Entry> | undefined => slice.get()[id];
    const require = (id: string): DeepReadonly<Entry> => {
      const entry = get(id);
      if (entry === undefined) {
        throw context.createError({
          kind: 'not-found',
          name: `${pascalCase(noun)}NotFoundError`,
          message: `${sentenceCase(noun)} '${id}' not found`,
          metadata: { [key]: id },
        });
      }
      return entry;
    };

    context.commands.register({
      name: commands.create,
      description: `Create a new ${noun}`,
      schema,
      handler: async (entry) => {
        const id = (entry as Entry)[key] as string;
        if (get(id) !== undefined) {
          throw context.createError({
            kind: 'conflict',
            name: `${pascalCase(noun)}AlreadyExistsError`,
            message: `${sentenceCase(noun)} '${id}' already exists`,
            metadata: { [key]: id },
          });
        }
        await additions.beforeSave?.(
          entry as Entry,
          undefined,
        );
        context.bus.emit(
          events.created,
          entry,
        );
      },
    });

    context.commands.register({
      name: commands.update,
      description: `Change the ${noun} with this ${key}. Only the fields in the patch change, and the ${key} cannot.`,
      schema: z.object({
        [key]: keySchema,
        patch,
      }),
      handler: async (args) => {
        const existing = require((args as Record<string, string>)[key] as string);
        const next = schema.parse(applyPatch(
          existing,
          (args as { patch: Record<string, unknown> }).patch,
        )) as Entry;
        await additions.beforeSave?.(
          next,
          existing,
        );
        context.bus.emit(
          events.updated,
          next,
        );
      },
    });

    context.commands.register({
      name: commands.delete,
      description: forceDelete
        ? `Delete the ${noun} with this ${key}. One that is in use is only deleted with \`force\`, and is then also removed from where it is used.`
        : `Delete the ${noun} with this ${key}`,
      schema: z.object({
        [key]: keySchema,
        ...(forceDelete ? { force: z.boolean().optional() } : {}),
      }),
      ...(forceDelete ? { overridesGuards: (args: unknown) => (args as { force?: boolean }).force === true } : {}),
      handler: async (args) => {
        const id = (args as Record<string, string>)[key] as string;
        const existing = require(id);
        await additions.beforeDelete?.(existing);
        context.bus.emit(
          events.deleted,
          { [key]: id },
        );
      },
    });

    return {
      slice,
      get,
      require,
    };
  };

  return {
    name,
    key,
    forceDelete,
    schema,
    patchSchema: patch,
    resource,
    register: register as Collection<Name, S, Key, Force>['register'],
  };
}
