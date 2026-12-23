import { z } from 'zod';
import type { ZodType } from 'zod';
import type { CommandRegistry } from '@/core/command';
import type { EventBus } from '@/core/events';
import type { Logger } from '@/core/logger';
import { createReducer } from '@/core/storage';
import type {
  DeepReadonly,
  SliceHandle,
  Store,
} from '@/core/storage';
import { describeIssues } from '@/core/utils';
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
  validated: unknown;
};

export type SettingsOptions = {
  bus: EventBus;
  store: Store;
  logger: Logger;
};

export class Settings {
  private readonly entries = new Map<string, Entry>();
  private readonly slice: SliceHandle<SettingsState>;
  private readonly bus: EventBus;
  private readonly logger: Logger;

  constructor(options: SettingsOptions) {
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
      throw createError({
        name: 'SettingsNotRegisteredError',
        component: 'settings',
        message: `No settings registered for '${plugin}'`,
        metadata: { plugin },
      });
    }

    const previous = this.read<Record<string, unknown>>(plugin);
    const merged: Record<string, unknown> = { ...previous };
    for (const [
      key,
      value,
    ] of Object.entries(patch)) {
      if (value === null) {
        delete merged[key];
      } else {
        merged[key] = value;
      }
    }
    const result = entry.schema.safeParse(merged);
    if (!result.success) {
      throw createError({
        name: 'SettingsInvalidError',
        component: 'settings',
        message: `Invalid settings for '${plugin}': ${describeIssues(result.error)}`,
        cause: result.error,
        metadata: { plugin },
      });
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

  registerCommands(commands: CommandRegistry): void {
    commands.register({
      name: 'settings:set',
      description: 'Update settings for a plugin (validated against schema)',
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
          validated: undefined,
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
      throw createError({
        name: 'SettingsNotRegisteredError',
        component: 'settings',
        message: `No settings registered for '${plugin}'`,
        metadata: { plugin },
      });
    }

    const slot = state[plugin];
    if (slot === undefined) {
      return entry.defaults as DeepReadonly<S>;
    }
    if (entry.validated === slot) {
      return slot as DeepReadonly<S>;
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
    entry.validated = slot;
    return result.data as DeepReadonly<S>;
  }
}
