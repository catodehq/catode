import { hasRole } from '@/core/auth';
import type { Role } from '@/core/auth';
import { parseStrictly } from '@/core/parseStrictly';
import {
  describeIssues,
  describeValue,
  isPlainObject,
} from '@/core/utils';
import { z } from '@/core/zod';
import { createError } from '@/lib/errors';
import type {
  CommandArgs,
  CommandArgsParameter,
  CommandMap,
  CommandResult,
} from '@catode/catode/wire';
import type {
  Command,
  CommandDefinition,
  CommandGuard,
  CommandSchemaCheck,
  ExecuteOptions,
} from './types';

/**
 * A command as a value, for one that is stored or passed around before it is run. To run a command now, pass its
 * name and args to `execute`; to run it later, pass them to `scheduler.scheduleOnce`.
 */
export function createCommand<N extends string>(
  name: string extends N ? N : never,
  args?: Record<string, unknown>,
): Command;
export function createCommand<K extends keyof CommandMap>(
  name: K,
  ...args: CommandArgsParameter<K>
): Record<K, CommandArgs<K>>;
export function createCommand(
  name: string,
  args: unknown = {},
): Record<string, unknown> {
  return { [name]: args };
}

/** The command a call of `execute` names: a name with its args, or a command that already is a value. */
export function commandFrom(
  command: string | Command,
  args: unknown,
): Command {
  return typeof command === 'string'
    ? { [command]: args ?? {} }
    : command;
}

export class CommandRegistry {
  private readonly definitions = new Map<string, CommandDefinition>();
  private readonly guards = new Map<string, CommandGuard[]>();

  register<S extends z.ZodType, N extends string>(definition: CommandDefinition<S, N> & { schema: CommandSchemaCheck<S, N> }): void {
    if (this.definitions.has(definition.name)) {
      throw createError({
        name: 'CommandAlreadyRegisteredError',
        component: 'command',
        message: `Command '${definition.name}' already registered`,
        metadata: { command: definition.name },
      });
    }
    this.definitions.set(
      definition.name,
      definition as CommandDefinition,
    );
  }

  // An objection from whoever depends on what the command would change. The command's owner need not know them.
  guard<K extends keyof CommandMap>(
    name: K,
    guard: CommandGuard<CommandArgs<K>>,
  ): void {
    const guards = this.guards.get(name) ?? [];
    guards.push(guard as CommandGuard);
    this.guards.set(
      name,
      guards,
    );
  }

  /**
   * Runs a command: by its name and args, or one that already is a value (a stored command, a request body, what
   * `createCommand` made), which also takes `options`.
   */
  async execute<N extends string>(
    name: string extends N ? N : never,
    args?: Record<string, unknown>,
  ): Promise<unknown>;
  async execute<K extends keyof CommandMap>(
    command: Record<K, CommandArgs<K>>,
    options?: ExecuteOptions,
  ): Promise<CommandResult<K>>;
  async execute(
    command: Command,
    options?: ExecuteOptions,
  ): Promise<unknown>;
  async execute<K extends keyof CommandMap>(
    name: K,
    ...args: CommandArgsParameter<K>
  ): Promise<CommandResult<K>>;
  async execute(
    command: string | Command,
    argsOrOptions?: unknown,
  ): Promise<unknown> {
    const {
      name,
      args,
    } = parseCommand(commandFrom(
      command,
      argsOrOptions,
    ));
    const options = typeof command === 'string' ? undefined : argsOrOptions as ExecuteOptions | undefined;
    const definition = this.definitions.get(name);
    if (!definition) {
      throw createError({
        kind: 'not-found',
        name: 'UnknownCommandError',
        component: 'command',
        message: `Unknown command: '${name}'`,
        metadata: { command: name },
      });
    }
    if (
      options?.maxRole !== undefined
      && !hasRole(
        options.maxRole,
        this.getRequiredRole(name),
      )
    ) {
      throw createError({
        kind: 'forbidden',
        name: 'CommandRoleExceededError',
        component: 'command',
        message:
          `Command '${name}' requires role '${this.getRequiredRole(name)}', above the '${options.maxRole}' `
          + 'ceiling for indirect execution — admin-only commands cannot run from a script, cron, or webhook.',
        metadata: {
          command: name,
          maxRole: options.maxRole,
          requiredRole: this.getRequiredRole(name),
        },
      });
    }
    const result = parseStrictly(
      definition.schema,
      args,
    );
    if (!result.success) {
      throw createError({
        kind: 'invalid',
        name: 'InvalidCommandArgsError',
        component: 'command',
        message: `Invalid args for command '${name}': ${describeIssues(result.error)}`,
        cause: result.error,
        metadata: { command: name },
      });
    }
    this.assertNotRefused(
      definition,
      result.data,
    );
    return definition.handler(result.data);
  }

  private assertNotRefused(
    definition: CommandDefinition,
    args: unknown,
  ): void {
    if (definition.overridesGuards?.(args) === true) {
      return;
    }
    const reasons = (this.guards.get(definition.name) ?? [])
      .map((guard) => guard(args as Record<string, unknown>))
      .filter((reason) => reason !== undefined);
    if (reasons.length > 0) {
      throw createError({
        kind: 'conflict',
        name: 'CommandRefusedError',
        component: 'command',
        message: `Refused: ${reasons.join('; ')}`,
        metadata: {
          command: definition.name,
          reasons,
        },
      });
    }
  }

  // What `execute` would accept right now, as a schema: for a command that is stored and run later.
  envelopeSchema(): z.ZodType<Command> {
    return z
      .record(
        z.string(),
        z.unknown(),
      )
      .superRefine((
        command,
        ctx,
      ) => {
        const keys = Object.keys(command);
        if (keys.length !== 1) {
          ctx.addIssue({
            code: 'custom',
            message: `A command has exactly one key, the command name; got ${keys.length}`,
          });
          return;
        }
        const name = keys[0]!;
        const definition = this.definitions.get(name);
        if (!definition) {
          ctx.addIssue({
            code: 'custom',
            path: [name],
            message: 'Unknown command',
          });
          return;
        }
        const args = command[name];
        if (!isPlainObject(args)) {
          ctx.addIssue({
            code: 'custom',
            path: [name],
            message: `Command args must be an object; got ${describeValue(args)}`,
          });
          return;
        }
        const result = parseStrictly(
          definition.schema,
          args,
        );
        if (!result.success) {
          for (const issue of result.error.issues) {
            ctx.addIssue({
              ...issue,
              path: [
                name,
                ...issue.path,
              ],
            });
          }
        }
      });
  }

  getDefinition(name: string): CommandDefinition | undefined {
    return this.definitions.get(name);
  }

  getDefinitions(): CommandDefinition[] {
    return [...this.definitions.values()];
  }

  // Unknown command → operator default, not open: dispatch fails with UnknownCommandError, not an auth bypass.
  getRequiredRole(name: string): Role {
    return this.definitions.get(name)?.requiredRole ?? 'operator';
  }
}

function parseCommand(command: Command): {
  name: string;
  args: Record<string, unknown>;
} {
  const keys = Object.keys(command);
  if (keys.length !== 1) {
    throw createError({
      kind: 'invalid',
      name: 'MalformedCommandError',
      component: 'command',
      message: `Command must have exactly one top-level key; got ${keys.length}`,
      metadata: { keys },
    });
  }
  const name = keys[0]!;
  const value = command[name];
  if (!isPlainObject(value)) {
    throw createError({
      kind: 'invalid',
      name: 'MalformedCommandError',
      component: 'command',
      message: `Command '${name}' value must be a plain object; got ${describeValue(value)}`,
      metadata: { command: name },
    });
  }
  return {
    name,
    args: value,
  };
}
