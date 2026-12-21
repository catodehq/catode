import { z } from 'zod';
import type { ZodType } from 'zod';
import type { Logger } from '@/core/logger';
import type { DeepReadonly } from '@/core/storage';
import { createError } from '@/lib/errors';
import { buildJsonSchema } from './buildJsonSchema.ts';
import { coreConfigSchema } from './types.ts';
import type { CoreConfig } from './types.ts';

export type ConfigOptions = {
  raw: unknown;
};

type Entry = {
  schema: ZodType<unknown>;
  value: unknown;
};

export class Config {
  private readonly raw: Record<string, unknown>;
  private readonly entries = new Map<string, Entry>();
  private readonly coreValue: DeepReadonly<CoreConfig>;
  private finalized = false;

  constructor(options: ConfigOptions) {
    this.raw = toRecord(options.raw);
    const coreResult = coreConfigSchema.safeParse(stripPluginSlices(this.raw));
    if (!coreResult.success) {
      throw createError({
        name: 'CoreConfigInvalidError',
        component: 'config',
        message: `Invalid core config: ${z.prettifyError(coreResult.error)}`,
        cause: coreResult.error,
      });
    }
    this.coreValue = coreResult.data as DeepReadonly<CoreConfig>;
  }

  core(): DeepReadonly<CoreConfig> {
    return this.coreValue;
  }

  registerPluginSchema(
    plugin: string,
    schema: ZodType<unknown>,
  ): void {
    const existing = this.entries.get(plugin);
    if (existing) {
      if (existing.schema !== schema) {
        throw createError({
          name: 'ConfigSchemaConflictError',
          component: 'config',
          message: `Config schema for '${plugin}' already registered with a different schema`,
          metadata: { plugin },
        });
      }
      return;
    }
    this.entries.set(
      plugin,
      {
        schema,
        value: undefined,
      },
    );
  }

  getPluginValue(plugin: string): unknown {
    return this.entries.get(plugin)?.value;
  }

  pluginNames(): string[] {
    return [...this.entries.keys()];
  }

  finalize(logger: Logger): void {
    if (this.finalized) {
      return;
    }
    const knownKeys = new Set<string>([
      ...CORE_KEYS,
      ...this.entries.keys(),
    ]);
    const unknownKeys = Object.keys(this.raw).filter((key) => !knownKeys.has(key));
    if (unknownKeys.length > 0) {
      logger.warn(
        { unknownKeys },
        'unknown top-level config keys; ignored',
      );
    }
    for (const [
      plugin,
      entry,
    ] of this.entries) {
      // Missing slice treated as `{}` so Zod `.default(...)` fields materialize.
      const rawSlice = this.raw[plugin] ?? {};
      const result = entry.schema.safeParse(rawSlice);
      if (!result.success) {
        throw createError({
          name: 'PluginConfigInvalidError',
          component: 'config',
          message: `Invalid config for '${plugin}': ${z.prettifyError(result.error)}`,
          cause: result.error,
          metadata: { plugin },
        });
      }
      entry.value = result.data;
    }
    this.finalized = true;
  }

  describeJsonSchema(): Record<string, unknown> {
    const pluginSchemas = new Map<string, ZodType<unknown>>();
    for (const [
      name,
      entry,
    ] of this.entries) {
      pluginSchemas.set(
        name,
        entry.schema,
      );
    }
    return buildJsonSchema(pluginSchemas);
  }
}

function toRecord(raw: unknown): Record<string, unknown> {
  if (raw === null || raw === undefined) {
    return {};
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw createError({
      name: 'ConfigShapeError',
      component: 'config',
      message: 'Config root must be an object',
    });
  }
  return { ...(raw as Record<string, unknown>) };
}

const CORE_KEYS: ReadonlySet<string> = new Set([
  'data-dir',
  'logger',
  'name',
  'plugins-dir',
]);

function stripPluginSlices(raw: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(raw).filter(([key]) => CORE_KEYS.has(key)));
}
