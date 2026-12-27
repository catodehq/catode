// Leaf module: both authPlugin.ts and restRoutes.ts import from here, never from each other.
// restRoutes evaluates route schemas at module load; a cycle would leave schema values undefined.
import { roleSchema } from '@/core/auth';
import { z } from '@/core/zod';

const NAME_MAX_LENGTH = 64;

export const clientIdSchema = z.uuid();

// The secret never reaches us — only its sha256 hex digest.
export const tokenHashSchema = z
  .string()
  .regex(
    /^[a-f0-9]{64}$/,
    'tokenHash must be a sha256 hex digest',
  );

export const clientNameSchema = z.string().min(1).max(NAME_MAX_LENGTH);

const metadataSchema = z.record(
  z.string(),
  z.unknown(),
);

export const accessRequestBodySchema = z.object({
  name: clientNameSchema,
  requestedRole: roleSchema.default('viewer'),
  tokenHash: tokenHashSchema,
  metadata: metadataSchema.optional(),
});

export const accessRequestSchema = accessRequestBodySchema.extend({ id: clientIdSchema });

export const approveSchema = z.object({
  id: clientIdSchema,
  role: roleSchema.optional(),
});

export const accessClientSchema = z.object({
  id: clientIdSchema,
  name: clientNameSchema,
  tokenHash: tokenHashSchema,
  requestedRole: roleSchema,
  role: roleSchema.optional(),
  status: z.enum([
    'pending',
    'approved',
    'revoked',
  ]),
  metadata: metadataSchema.optional(),
  requestedAt: z.iso.datetime(),
  approvedAt: z.iso.datetime().optional(),
  revokedAt: z.iso.datetime().optional(),
});
