import type { Plugin } from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import { certsTool } from './certsTool';
import { certsConfigSchema } from './configSchema';
import { fetchCertificate } from './fetchCertificate';
import { registerCertsRestRoutes } from './restRoutes';
import type {
  CertsConfig,
  CertsState,
  Certificate,
} from './types';

const NAME_MAX_LENGTH = 64;

export const certNameSchema = z
  .string()
  .min(1)
  .max(NAME_MAX_LENGTH)
  .regex(
    /^[a-zA-Z0-9](?:[a-zA-Z0-9_-]*[a-zA-Z0-9])?$/,
    'cert name must be alphanumeric, with `-` or `_` allowed in the middle',
  );

export const fingerprintSchema = z
  .string()
  .regex(
    /^sha256\/[A-Za-z0-9+/]+={0,2}$/,
    'fingerprint must be sha256/<base64>',
  );

export const certificateSchema = z.object({
  name: certNameSchema,
  fingerprint: fingerprintSchema,
  subject: z.string().optional(),
  issuer: z.string().optional(),
  validFrom: z.iso.datetime().optional(),
  validTo: z.iso.datetime().optional(),
  addedAt: z.iso.datetime().optional(),
});

export const certificateImportSchema = z.object({
  name: certNameSchema,
  url: z.url(),
  replace: z.boolean().default(false),
});

export const certsResource: ResourceDescriptor = {
  name: 'certs',
  slice: 'certs',
  key: 'name',
  description: 'Trusted certificates for accepting self-signed certs in the renderer',
  keySchema: certNameSchema,
  commands: {
    create: 'certs:create',
    delete: 'certs:delete',
  },
  bodySchema: {
    create: certificateSchema.omit({ addedAt: true }),
  },
};

export const certsPlugin: Plugin<CertsConfig> = {
  name: 'certs',
  configSchema: certsConfigSchema,
  tools: [certsTool],
  resources: [certsResource],
  rendererSlices: ['certs'],
  httpRoutes: registerCertsRestRoutes,

  onRegister(context) {
    const slice = context.store.register<CertsState>({
      name: 'certs',
      initialState: {},
      persistent: true,
      stateSchema: z.record(
        z.string(),
        certificateSchema,
      ),
      reducer: createReducer<CertsState>({
        'certs:created': (
          state,
          cert,
        ) => {
          state[cert.name] = cert;
        },
        'certs:updated': (
          state,
          cert,
        ) => {
          state[cert.name] = cert;
        },
        'certs:deleted': (
          state,
          { name },
        ) => {
          delete state[name];
        },
      }),
    });

    context.commands.register({
      name: 'certs:create',
      description: 'Add a trusted certificate by name + fingerprint',
      schema: certificateSchema,
      handler: (input) => {
        if (slice.get()[input.name] !== undefined) {
          throw context.createError({
            name: 'CertAlreadyExistsError',
            message: `Cert '${input.name}' already exists`,
            metadata: { name: input.name },
          });
        }
        const cert: Certificate = {
          ...input,
          addedAt: input.addedAt ?? new Date().toISOString(),
        };
        context.bus.emit(
          'certs:created',
          cert,
        );
      },
    });

    context.commands.register({
      name: 'certs:delete',
      description: 'Remove a trusted certificate',
      schema: z.object({ name: certNameSchema }),
      handler: ({ name }) => {
        if (slice.get()[name] === undefined) {
          throw context.createError({
            name: 'CertNotFoundError',
            message: `Cert '${name}' not found`,
            metadata: { name },
          });
        }
        context.bus.emit(
          'certs:deleted',
          { name },
        );
      },
    });

    context.commands.register({
      name: 'certs:import',
      description: 'Fetch a certificate from an https URL and store its fingerprint',
      schema: certificateImportSchema,
      handler: async ({
        name,
        url,
        replace,
      }) => {
        const existing = slice.get()[name];
        if (existing !== undefined && !replace) {
          throw context.createError({
            name: 'CertAlreadyExistsError',
            message: `Cert '${name}' already exists (pass replace: true to overwrite)`,
            metadata: { name },
          });
        }
        const fetched = await fetchCertificate(
          url,
          context.config.connectTimeoutMs,
        ).catch((cause: unknown) => {
          throw context.createError({
            name: 'CertImportFailedError',
            message: `Failed to import certificate from ${url}: ${cause instanceof Error ? cause.message : String(cause)}`,
            cause,
            metadata: {
              name,
              url,
            },
          });
        });
        const cert: Certificate = {
          name,
          fingerprint: fetched.fingerprint,
          subject: fetched.subject,
          issuer: fetched.issuer,
          validFrom: fetched.validFrom,
          validTo: fetched.validTo,
          addedAt: new Date().toISOString(),
        };
        context.bus.emit(
          existing === undefined ? 'certs:created' : 'certs:updated',
          cert,
        );
      },
    });
  },
};
