import { hasRole } from '@/core/auth';
import type {
  AuthResult,
  Role,
} from '@/core/auth';
import { createError } from '@/lib/errors';

export type Operation
  = | { kind: 'command';
    name: string; }
    | { kind: 'query';
      name: string; }
      | { kind: 'read';
        name?: string; }
        | { kind: 'write' };

export type AuthzDecision
  = | { allowed: true }
    | { allowed: false;
      reason: 'unauthenticated' | 'forbidden'; };

export type AuthorizerOptions = {
  commandRole: (name: string) => Role;
  queryRole: (name: string) => Role;
};

const DEFAULT_READ_ROLE: Role = 'viewer';
const DEFAULT_WRITE_ROLE: Role = 'operator';

export class Authorizer {
  private readonly commandRole: (name: string) => Role;
  private readonly queryRole: (name: string) => Role;
  private readonly readRoles = new Map<string, Role>();

  constructor(options: AuthorizerOptions) {
    this.commandRole = options.commandRole;
    this.queryRole = options.queryRole;
  }

  registerReadRole(
    operation: string,
    role: Role,
  ): void {
    // Loud on conflict — silent last-write-wins could silently downgrade an admin read to viewer.
    if (this.readRoles.has(operation)) {
      throw createError({
        name: 'ReadRoleAlreadyRegisteredError',
        component: 'authz',
        message: `A read role is already registered for operation '${operation}'`,
        metadata: { operation },
      });
    }
    this.readRoles.set(
      operation,
      role,
    );
  }

  authorize(
    auth: AuthResult,
    operation: Operation,
  ): AuthzDecision {
    if (auth.kind === 'disabled') {
      return { allowed: true };
    }
    if (auth.kind === 'anonymous') {
      return {
        allowed: false,
        reason: 'unauthenticated',
      };
    }
    return hasRole(
      auth.role,
      this.requiredRole(operation),
    )
      ? { allowed: true }
      : {
          allowed: false,
          reason: 'forbidden',
        };
  }

  private requiredRole(operation: Operation): Role {
    if (operation.kind === 'command') {
      return this.commandRole(operation.name);
    }
    if (operation.kind === 'query') {
      return this.queryRole(operation.name);
    }
    if (operation.kind === 'write') {
      return DEFAULT_WRITE_ROLE;
    }
    if (operation.name === undefined) {
      return DEFAULT_READ_ROLE;
    }
    return this.readRoles.get(operation.name) ?? DEFAULT_READ_ROLE;
  }
}
