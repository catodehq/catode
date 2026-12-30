import type { Plugin } from '@/core/plugin';
import { createReducer } from '@/core/storage';
import type { DeepReadonly } from '@/core/storage';
import { z } from '@/core/zod';
import { accessTool } from './accessTool';
import { resolvePrincipal } from './authenticator';
import { authConfigSchema } from './configSchema';
import { registerAuthRestRoutes } from './restRoutes';
import {
  accessClientSchema,
  approveSchema,
  clientIdSchema,
  accessRequestSchema,
} from './schemas';
import { buildTrustMatcher } from './trustedNetworks';
import type {
  AuthConfig,
  AuthState,
  AccessClient,
} from './types';

export const authPlugin: Plugin<AuthConfig> = {
  name: 'auth',
  configSchema: authConfigSchema,
  tools: [accessTool],
  httpRoutes: registerAuthRestRoutes,

  onRegister(context) {
    const slice = context.store.register<AuthState>({
      name: 'access',
      initialState: {},
      persistent: true,
      stateSchema: z.record(
        z.string(),
        accessClientSchema,
      ),
      reducer: createReducer<AuthState>({
        'auth:requested': (
          state,
          client,
        ) => {
          state[client.id] = client;
        },
        'auth:approved': (
          state,
          {
            id,
            role,
            approvedAt,
          },
        ) => {
          const client = state[id];
          if (client) {
            client.status = 'approved';
            client.role = role;
            client.approvedAt = approvedAt;
            delete client.revokedAt;
          }
        },
        'auth:rejected': (
          state,
          { id },
        ) => {
          delete state[id];
        },
        'auth:revoked': (
          state,
          {
            id,
            revokedAt,
          },
        ) => {
          const client = state[id];
          if (client) {
            client.status = 'revoked';
            client.revokedAt = revokedAt;
          }
        },
      }),
    });

    if (context.config.enabled) {
      let matchTrustedRole;
      try {
        matchTrustedRole = buildTrustMatcher(context.config.trustedNetworks);
      } catch (cause) {
        throw context.createError({
          name: 'AuthTrustedNetworksInvalidError',
          message: `auth.trustedNetworks has an invalid CIDR: ${cause instanceof Error ? cause.message : String(cause)}`,
          cause,
        });
      }
      context.authn.register((request) =>
        resolvePrincipal(
          request,
          {
            matchTrustedRole,
            store: context.store,
          },
        ));
    }

    context.authz.registerReadRole(
      'access',
      'admin',
    );

    // admin-only: the public request route mints the id server-side; this raw
    // command accepts a caller-supplied id/tokenHash/role via POST /commands.
    context.commands.register({
      name: 'auth:request',
      description: 'Create an access request, which an admin can approve or reject',
      requiredRole: 'admin',
      schema: accessRequestSchema,
      handler: (input) => {
        if (slice.get()[input.id] !== undefined) {
          throw context.createError({
            kind: 'conflict',
            name: 'AccessClientAlreadyExistsError',
            message: `Access client '${input.id}' already exists`,
            metadata: { id: input.id },
          });
        }
        const client: AccessClient = {
          id: input.id,
          name: input.name,
          tokenHash: input.tokenHash,
          requestedRole: input.requestedRole,
          status: 'pending',
          metadata: input.metadata,
          requestedAt: new Date().toISOString(),
        };
        context.bus.emit(
          'auth:requested',
          client,
        );
      },
    });

    context.commands.register({
      name: 'auth:approve',
      description: 'Approve an access request. Set `role` to grant a different role than the requested one.',
      requiredRole: 'admin',
      schema: approveSchema,
      handler: ({
        id,
        role,
      }) => {
        const client = requireClient(id);
        context.bus.emit(
          'auth:approved',
          {
            id,
            role: role ?? client.requestedRole,
            approvedAt: new Date().toISOString(),
          },
        );
      },
    });

    context.commands.register({
      name: 'auth:reject',
      description: 'Reject and delete an access request',
      requiredRole: 'admin',
      schema: z.object({ id: clientIdSchema }),
      handler: ({ id }) => {
        requireClient(id);
        context.bus.emit(
          'auth:rejected',
          { id },
        );
      },
    });

    context.commands.register({
      name: 'auth:revoke',
      description: 'Revoke the access of a client. Its token becomes invalid.',
      requiredRole: 'admin',
      schema: z.object({ id: clientIdSchema }),
      handler: ({ id }) => {
        if (requireClient(id).status === 'revoked') {
          return;
        }
        context.bus.emit(
          'auth:revoked',
          {
            id,
            revokedAt: new Date().toISOString(),
          },
        );
      },
    });

    function requireClient(id: string): DeepReadonly<AccessClient> {
      const client = slice.get()[id];
      if (client === undefined) {
        throw context.createError({
          kind: 'not-found',
          name: 'AccessClientNotFoundError',
          message: `Access client '${id}' not found`,
          metadata: { id },
        });
      }
      return client;
    }
  },
};
