import { z } from 'zod';
import type { ZodType } from 'zod';
import type { CommandRegistry } from '@/core/command';
import type { EventBus } from '@/core/events';
import type { Logger } from '@/core/logger';
import {
  parseStrictly,
  unknownKeysIssue,
} from '@/core/parseStrictly';
import { applyPatch } from '@/core/patch';
import { findReferences } from '@/core/reference';
import { createReducer } from '@/core/storage';
import type {
  DeepReadonly,
  SliceHandle,
  Store,
} from '@/core/storage';
import {
  describeIssues,
  inputJsonSchema,
  isPlainObject,
} from '@/core/utils';
import { createError } from '@/lib/errors';
import type {
  PluginSettingsApi,
  SettingsHandle,
  SettingsState,
} from './types';

const SLICE_NAME = 'settings';

type Entry = {
  schema: ZodType<unknown>;
  defaults: unknown;
  parsed: {
    stored: unknown;
    value: unknown;
  } | undefined;
};

export type SettingsOptions = {
  bus: EventBus;
  store: Store;
  logger: Logger;
};

function invalidSettings(
  plugin: string,
  cause: z.ZodError,
): Error {
  return createError({
    kind: 'invalid',
    name: 'SettingsInvalidError',
    component: 'settings',
    message: `Invalid settings for '${plugin}': ${describeIssues(cause)}`,
    cause,
    metadata: { plugin },
  });
}

/**
 * The keys of a patch that name no setting. Asked of the patch and not of the merged settings:
 * a key that removes (`null`) leaves nothing behind to find there.
 */
function undeclaredKeys(
  schema: ZodType<unknown>,
  patch: Record<string, unknown>,
): z.ZodError | undefined {
  const {
    properties,
    additionalProperties,
  } = inputJsonSchema(schema);
  const takesAnyKey = additionalProperties !== undefined && additionalProperties !== false;
  if (!isPlainObject(properties) || takesAnyKey) {
    return undefined;
  }
  const keys = Object.keys(patch).filter((key) => patch[key] !== undefined && !Object.hasOwn(
    properties,
    key,
  ));
  return keys.length === 0
    ? undefined
    : new z.ZodError([
        unknownKeysIssue(
          keys,
          [],
          patch,
        ),
      ]);
}

function unknownSettings(plugin: string): Error {
  return createError({
    kind: 'not-found',
    name: 'UnknownSettingsError',
    component: 'settings',
    message: `No settings registered for '${plugin}'`,
    metadata: { plugin },
  });
}

export class Settings {
  private readonly entries = new Map<string, Entry>();
  private readonly slice: SliceHandle<SettingsState>;
  private readonly store: Store;
  private readonly bus: EventBus;
  private readonly logger: Logger;

  constructor(options: SettingsOptions) {
    this.store = options.store;
    this.bus = options.bus;
    this.logger = options.logger;
    this.slice = options.store.register<SettingsState>({
      name: SLICE_NAME,
      initialState: {},
      persistent: true,
      stateSchema: z.record(
        z.string(),
        z.unknown(),
      ),
      reducer: createReducer<SettingsState>({
        'settings:changed': (
          state,
          {
            plugin,
            next,
          },
        ) => {
          state[plugin] = next;
        },
      }),
    });
  }

  forPlugin(plugin: string): PluginSettingsApi {
    return {
      register: <S>(schema: ZodType<S>): SettingsHandle<S> => this.register<S>(
        plugin,
        schema,
      ),
      get: (name) => this.get(name),
      describeJsonSchema: () => this.describeJsonSchema(),
      pluginNames: () => this.pluginNames(),
    };
  }

  get(plugin: string): unknown {
    if (!this.entries.has(plugin)) {
      return undefined;
    }
    return this.read<unknown>(plugin);
  }

  pluginNames(): string[] {
    return [...this.entries.keys()];
  }

  describeJsonSchema(): Record<string, unknown> {
    const schemas: Record<string, unknown> = {};
    for (const [
      name,
      entry,
    ] of this.entries) {
      schemas[name] = z.toJSONSchema(entry.schema);
    }
    return schemas;
  }

  async update(
    plugin: string,
    patch: Record<string, unknown>,
  ): Promise<void> {
    const entry = this.entries.get(plugin);
    if (!entry) {
      throw unknownSettings(plugin);
    }

    const undeclared = undeclaredKeys(
      entry.schema,
      patch,
    );
    if (undeclared !== undefined) {
      throw invalidSettings(
        plugin,
        undeclared,
      );
    }
    const previous = this.read<Record<string, unknown>>(plugin);
    const result = parseStrictly(
      entry.schema,
      applyPatch(
        previous,
        patch,
      ),
    );
    if (!result.success) {
      throw invalidSettings(
        plugin,
        result.error,
      );
    }
    const dangling = this.danglingReferences(
      entry.schema,
      previous,
      result.data,
    );
    if (dangling !== undefined) {
      throw invalidSettings(
        plugin,
        dangling,
      );
    }
    this.bus.emit(
      'settings:changed',
      {
        plugin,
        previous,
        next: result.data,
      },
    );
  }

  /**
   * Only references that are new: one that is already set may be missing for now
   * (its provider is late), and must not block a change to another field.
   */
  private danglingReferences(
    schema: ZodType<unknown>,
    previous: unknown,
    next: unknown,
  ): z.ZodError | undefined {
    const jsonSchema = z.toJSONSchema(schema) as Parameters<typeof findReferences>[0];
    const known = findReferences(
      jsonSchema,
      previous,
    );
    const dangling = findReferences(
      jsonSchema,
      next,
    ).filter(({
      slice,
      key,
    }) => !known.some((reference) => reference.slice === slice && reference.key === key)
      && !Object.hasOwn(
        this.store.slice<Record<string, unknown>>(slice).get(),
        key,
      ));
    return dangling.length === 0
      ? undefined
      : new z.ZodError(dangling.map(({
          slice,
          key,
          path,
        }) => ({
          code: 'custom',
          path,
          input: key,
          message: `'${key}' does not exist in ${slice}`,
        })));
  }

  registerCommands(commands: CommandRegistry): void {
    commands.register({
      name: 'settings:set',
      description: 'Change the settings of a plugin',
      requiredRole: 'admin',
      schema: z.object({
        plugin: z.string(),
        patch: z.record(
          z.string(),
          z.unknown(),
        ),
      }),
      handler: async (args) => {
        await this.update(
          args.plugin,
          args.patch,
        );
      },
    });
  }

  private register<S>(
    plugin: string,
    schema: ZodType<S>,
  ): SettingsHandle<S> {
    const existing = this.entries.get(plugin);
    if (existing) {
      if (existing.schema !== (schema as ZodType<unknown>)) {
        throw createError({
          name: 'SettingsSchemaConflictError',
          component: 'settings',
          message: `Settings for '${plugin}' already registered with a different schema`,
          metadata: { plugin },
        });
      }
    } else {
      const defaults = schema.parse({});
      this.entries.set(
        plugin,
        {
          schema: schema as ZodType<unknown>,
          defaults,
          parsed: undefined,
        },
      );
    }
    return this.handle<S>(plugin);
  }

  private handle<S>(plugin: string): SettingsHandle<S> {
    return {
      get: () => this.read<S>(plugin),
      subscribe: <R>(
        selector: (state: DeepReadonly<S>) => R,
        listener: (next: R, previous: R) => void,
      ): (() => void) =>
        this.slice.subscribe(
          (state) => selector(this.readFromState<S>(
            plugin,
            state,
          )),
          listener,
        ),
      update: (patch) => this.update(
        plugin,
        patch as Record<string, unknown>,
      ),
    };
  }

  private read<S>(plugin: string): DeepReadonly<S> {
    return this.readFromState<S>(
      plugin,
      this.slice.get(),
    );
  }

  private readFromState<S>(
    plugin: string,
    state: DeepReadonly<SettingsState>,
  ): DeepReadonly<S> {
    const entry = this.entries.get(plugin);
    if (!entry) {
      throw unknownSettings(plugin);
    }

    const slot = state[plugin];
    if (slot === undefined) {
      return entry.defaults as DeepReadonly<S>;
    }
    if (entry.parsed?.stored === slot) {
      return entry.parsed.value as DeepReadonly<S>;
    }

    const result = entry.schema.safeParse(slot);
    if (!result.success) {
      this.logger.warn(
        {
          plugin,
          error: result.error.message,
        },
        'invalid persisted settings, using defaults',
      );
      return entry.defaults as DeepReadonly<S>;
    }
    entry.parsed = {
      stored: slot,
      value: result.data,
    };
    return result.data as DeepReadonly<S>;
  }
}
