import {
  describe,
  expect,
  it,
} from 'vitest';
import type {
  AuthResult,
  Role,
} from '@/core/auth';
import { Authorizer } from './Authorizer';

const COMMAND_ROLES: Record<string, Role> = {
  'channels:create': 'operator',
  'auth:approve': 'admin',
};

const QUERY_ROLES: Record<string, Role> = {
  'access:pending': 'admin',
};

function build(): Authorizer {
  const authz = new Authorizer({
    commandRole: (name) => COMMAND_ROLES[name] ?? 'operator',
    queryRole: (name) => QUERY_ROLES[name] ?? 'viewer',
  });
  authz.registerReadRole(
    'access',
    'admin',
  );
  return authz;
}

const principal = (role: Role): AuthResult => ({
  kind: 'principal',
  role,
  via: 'token',
});
const ANONYMOUS: AuthResult = { kind: 'anonymous' };
const DISABLED: AuthResult = { kind: 'disabled' };

describe(
  'Authorizer',
  () => {
    it(
      'allows everything when auth is disabled',
      () => {
        expect(build().authorize(
          DISABLED,
          {
            kind: 'command',
            name: 'auth:approve',
          },
        )).toEqual({ allowed: true });
      },
    );

    it(
      'denies an anonymous caller as unauthenticated',
      () => {
        expect(build().authorize(
          ANONYMOUS,
          { kind: 'read' },
        )).toEqual({
          allowed: false,
          reason: 'unauthenticated',
        });
      },
    );

    it(
      'command op: resolves the role from the command',
      () => {
        const authz = build();
        expect(authz.authorize(
          principal('operator'),
          {
            kind: 'command',
            name: 'auth:approve',
          },
        )).toEqual({
          allowed: false,
          reason: 'forbidden',
        });
        expect(authz.authorize(
          principal('admin'),
          {
            kind: 'command',
            name: 'auth:approve',
          },
        )).toEqual({ allowed: true });
        expect(authz.authorize(
          principal('operator'),
          {
            kind: 'command',
            name: 'channels:create',
          },
        )).toEqual({ allowed: true });
      },
    );

    it(
      'query op: resolves the role from the query',
      () => {
        const authz = build();
        expect(authz.authorize(
          principal('operator'),
          {
            kind: 'query',
            name: 'access:pending',
          },
        )).toEqual({
          allowed: false,
          reason: 'forbidden',
        });
        expect(authz.authorize(
          principal('admin'),
          {
            kind: 'query',
            name: 'access:pending',
          },
        )).toEqual({ allowed: true });
        expect(authz.authorize(
          principal('viewer'),
          {
            kind: 'query',
            name: 'screenshots:latest',
          },
        )).toEqual({ allowed: true });
      },
    );

    it(
      'named read: registered role applies; unregistered read defaults to viewer',
      () => {
        const authz = build();
        expect(authz.authorize(
          principal('operator'),
          {
            kind: 'read',
            name: 'access',
          },
        )).toEqual({
          allowed: false,
          reason: 'forbidden',
        });
        expect(authz.authorize(
          principal('admin'),
          {
            kind: 'read',
            name: 'access',
          },
        )).toEqual({ allowed: true });
        expect(authz.authorize(
          principal('viewer'),
          {
            kind: 'read',
            name: 'channels',
          },
        )).toEqual({ allowed: true });
      },
    );

    it(
      'defaults: unnamed read → viewer, unnamed write → operator',
      () => {
        const authz = build();
        expect(authz.authorize(
          principal('viewer'),
          { kind: 'read' },
        )).toEqual({ allowed: true });
        expect(authz.authorize(
          principal('viewer'),
          { kind: 'write' },
        )).toEqual({
          allowed: false,
          reason: 'forbidden',
        });
        expect(authz.authorize(
          principal('operator'),
          { kind: 'write' },
        )).toEqual({ allowed: true });
      },
    );

    it(
      'hierarchy: admin satisfies an operator-required op',
      () => {
        expect(build().authorize(
          principal('admin'),
          { kind: 'write' },
        )).toEqual({ allowed: true });
      },
    );

    it(
      'registerReadRole throws on a duplicate operation name',
      () => {
        const authz = build(); // already registered 'access'
        expect(() => authz.registerReadRole(
          'access',
          'viewer',
        )).toThrowError(/ReadRoleAlreadyRegisteredError|already registered/);
      },
    );
  },
);
