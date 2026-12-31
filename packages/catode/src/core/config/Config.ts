import { z } from 'zod';
import type { ZodType } from 'zod';
import type { Logger } from '@/core/logger';
import { droppedKeyPaths } from '@/core/parseStrictly';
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
  private readonly unknownInCore: string[];
  private unknown: readonly string[] = [];
  private finalized = false;

  constructor(options: ConfigOptions) {
    this.raw = toRecord(options.raw);
    const rawCore = stripPluginSlices(this.raw);
    const coreResult = coreConfigSchema.safeParse(rawCore);
    if (!coreResult.success) {
      throw createError({
        name: 'CoreConfigInvalidError',
        component: 'config',
        message: `Invalid core config: ${z.prettifyError(coreResult.error)}`,
        cause: coreResult.error,
      });
    }
    this.coreValue = coreResult.data as DeepReadonly<CoreConfig>;
    this.unknownInCore = optionsDroppedFrom(
      rawCore,
      coreResult.data,
    );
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

  /**
   * The options the config holds that nothing reads, each as a dotted path (`foo`, `rest-api.prt`).
   * Empty until `finalize` has run.
   */
  unknownOptions(): readonly string[] {
    return this.unknown;
  }

  finalize(logger: Logger): void {
    if (this.finalized) {
      return;
    }
    const knownKeys = new Set<string>([
      ...CORE_KEYS,
      ...this.entries.keys(),
    ]);
    const unknownInSlices: string[] = [];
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
      unknownInSlices.push(...optionsDroppedFrom(
        rawSlice,
        result.data,
        plugin,
      ));
    }
    this.unknown = [
      ...Object.keys(this.raw).filter((key) => !knownKeys.has(key)),
      ...this.unknownInCore,
      ...unknownInSlices,
    ];
    if (this.unknown.length > 0) {
      logger.warn(
        { unknownOptions: this.unknown },
        'unknown config options; ignored',
      );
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

function optionsDroppedFrom(
  raw: unknown,
  parsed: unknown,
  section?: string,
): string[] {
  return droppedKeyPaths(
    raw,
    parsed,
  ).map((path) => [
    ...(section === undefined ? [] : [section]),
    ...path,
  ].join('.'));
}

function stripPluginSlices(raw: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(raw).filter(([key]) => CORE_KEYS.has(key)));
}
