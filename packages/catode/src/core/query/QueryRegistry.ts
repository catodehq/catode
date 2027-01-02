import type { Role } from '@/core/auth';
import { parseStrictly } from '@/core/parseStrictly';
import type { Store } from '@/core/storage';
import {
  describeIssues,
  describeValue,
  inputJsonSchema,
  isPlainObject,
} from '@/core/utils';
import type { ZodType } from '@/core/zod';
import { createError } from '@/lib/errors';
import type {
  QueryArgsParameter,
  QueryMap,
} from '@catode/catode/wire';
import type {
  QueryDefinition,
  QueryDescription,
  QuerySchemaCheck,
} from './types';

export type QueryRegistryOptions = {
  store: Store;
};

export type PluginQueryApi = Pick<QueryRegistry, 'register' | 'read' | 'describe' | 'getDefinition' | 'getReadRole'>;

export class QueryRegistry {
  private readonly definitions = new Map<string, QueryDefinition>();
  private readonly owners = new Map<string, string>();
  private readonly store: Store;
  private slicesChecked = false;

  constructor(options: QueryRegistryOptions) {
    this.store = options.store;
  }

  register<State extends Record<string, unknown>, S extends ZodType, N extends string>(definition: QueryDefinition<State, S, N> & { schema: QuerySchemaCheck<S, N> }): void {
    this.add(definition);
  }

  /** The registry as one plugin sees it: a query it registers is recorded as that plugin's. */
  forPlugin(plugin: string): PluginQueryApi {
    return {
      register: (definition) => this.add(
        definition,
        plugin,
      ),
      read: this.read.bind(this) as QueryRegistry['read'],
      describe: () => this.describe(),
      getDefinition: (name) => this.getDefinition(name),
      getReadRole: (name) => this.getReadRole(name),
    };
  }

  private add<State extends Record<string, unknown>, S extends ZodType>(
    definition: QueryDefinition<State, S>,
    owner?: string,
  ): void {
    if (this.definitions.has(definition.name)) {
      throw createError({
        name: 'QueryAlreadyRegisteredError',
        component: 'query',
        message: `Query '${definition.name}' already registered`,
        metadata: { query: definition.name },
      });
    }
    const stored = definition as QueryDefinition;
    if (this.slicesChecked) {
      this.assertSlicesOf(
        stored,
        this.sliceNames(),
        owner,
      );
    }
    this.definitions.set(
      definition.name,
      stored,
    );
    if (owner !== undefined) {
      this.owners.set(
        definition.name,
        owner,
      );
    }
  }

  // Called once every plugin has registered its slices; a query registered later is checked on the spot.
  assertSlices(): void {
    const registered = this.sliceNames();
    for (const definition of this.definitions.values()) {
      this.assertSlicesOf(
        definition,
        registered,
        this.owners.get(definition.name),
      );
    }
    this.slicesChecked = true;
  }

  read<K extends keyof QueryMap>(
    name: K,
    ...args: QueryArgsParameter<K>
  ): QueryMap[K]['result'];
  read<N extends string>(
    name: string extends N ? N : never,
    args?: Record<string, unknown>,
  ): unknown;
  read(
    name: string,
    args: unknown = {},
  ): unknown {
    const definition = this.definitions.get(name);
    if (!definition) {
      throw createError({
        kind: 'not-found',
        name: 'UnknownQueryError',
        component: 'query',
        message: `Unknown query: '${name}'`,
        metadata: { query: name },
      });
    }
    const parsed = parseStrictly(
      definition.schema,
      args,
    );
    if (!parsed.success) {
      throw createError({
        kind: 'invalid',
        name: 'InvalidQueryArgsError',
        component: 'query',
        message: `Invalid args for query '${name}': ${describeIssues(parsed.error)}`,
        cause: parsed.error,
        metadata: { query: name },
      });
    }
    const state = Object.fromEntries(definition.slices.map((slice) => [
      slice,
      this.store.slice(slice).get(),
    ]));
    const result = definition.select(
      state,
      parsed.data,
    );
    if (isThenable(result)) {
      result.then(
        undefined,
        () => undefined,
      );
      throw createError({
        name: 'QueryNotSynchronousError',
        component: 'query',
        message: `Query '${name}' returned a promise; a query is a synchronous function of state`,
        metadata: { query: name },
      });
    }
    return result;
  }

  describe(): QueryDescription[] {
    return [...this.definitions.values()].map((definition) => ({
      name: definition.name,
      ...(definition.description === undefined ? {} : { description: definition.description }),
      slices: definition.slices,
      schema: inputJsonSchema(definition.schema),
    }));
  }

  getDefinition(name: string): QueryDefinition | undefined {
    return this.definitions.get(name);
  }

  // Unknown query → viewer default, not open: the read fails with UnknownQueryError.
  getReadRole(name: string): Role {
    return this.definitions.get(name)?.readRole ?? 'viewer';
  }

  private sliceNames(): Set<string> {
    return new Set(this.store.getSliceNames());
  }

  private assertSlicesOf(
    definition: QueryDefinition,
    registered: Set<string>,
    owner: string | undefined,
  ): void {
    const missing = definition.slices.filter((slice) => !registered.has(slice));
    if (missing.length > 0) {
      throw createError({
        name: 'QuerySliceMissingError',
        component: 'query',
        message: `Query '${definition.name}' reads ${missing.map((slice) => `'${slice}'`).join(', ')}, which no plugin registered as a slice`,
        metadata: {
          query: definition.name,
          missing,
          ...(owner === undefined ? {} : { plugin: owner }),
        },
      });
    }
  }
}

export function parseQuery(query: Record<string, unknown>): {
  name: string;
  args: Record<string, unknown>;
} {
  const keys = Object.keys(query);
  if (keys.length !== 1) {
    throw createError({
      kind: 'invalid',
      name: 'MalformedQueryError',
      component: 'query',
      message: `Query must have exactly one top-level key; got ${keys.length}`,
      metadata: { keys },
    });
  }
  const name = keys[0]!;
  const value = query[name];
  if (!isPlainObject(value)) {
    throw createError({
      kind: 'invalid',
      name: 'MalformedQueryError',
      component: 'query',
      message: `Query '${name}' value must be a plain object; got ${describeValue(value)}`,
      metadata: { query: name },
    });
  }
  return {
    name,
    args: value,
  };
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return typeof value === 'object'
    && value !== null
    && typeof (value as { then?: unknown }).then === 'function';
}
