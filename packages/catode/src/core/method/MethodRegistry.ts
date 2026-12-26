import { describeIssues } from '@/core/utils';
import type { z } from '@/core/zod';
import { createError } from '@/lib/errors';
import type { MethodMap } from '@catode/catode';
import type { MethodDefinition } from './types';

type MethodArgsParameter<K extends keyof MethodMap> = Record<string, never> extends MethodMap[K]['args']
  ? [args?: MethodMap[K]['args']]
  : [args: MethodMap[K]['args']];

export class MethodRegistry {
  private readonly definitions = new Map<string, MethodDefinition>();

  register<S extends z.ZodType>(definition: MethodDefinition<S>): void {
    if (this.definitions.has(definition.name)) {
      throw createError({
        name: 'MethodAlreadyRegisteredError',
        component: 'method',
        message: `Method '${definition.name}' already registered`,
        metadata: { method: definition.name },
      });
    }
    this.definitions.set(
      definition.name,
      definition as MethodDefinition,
    );
  }

  call<K extends keyof MethodMap>(
    name: K,
    ...args: MethodArgsParameter<K>
  ): Promise<MethodMap[K]['result']>;
  call<N extends string>(
    name: string extends N ? N : never,
    args?: Record<string, unknown>,
  ): Promise<unknown>;
  async call(
    name: string,
    args: unknown = {},
  ): Promise<unknown> {
    const definition = this.definitions.get(name);
    if (!definition) {
      throw createError({
        name: 'UnknownMethodError',
        component: 'method',
        message: `Unknown method: '${name}'`,
        metadata: { method: name },
      });
    }
    const parsed = definition.schema.safeParse(args);
    if (!parsed.success) {
      throw createError({
        name: 'InvalidMethodArgsError',
        component: 'method',
        message: `Invalid args for method '${name}': ${describeIssues(parsed.error)}`,
        cause: parsed.error,
        metadata: { method: name },
      });
    }
    return definition.handler(parsed.data);
  }
}
