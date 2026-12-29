// Leaf module: certsPlugin.ts and restRoutes.ts both import from here, never from each other.
// restRoutes builds its body schema at module load; a cycle would leave the name schema undefined.
import { z } from '@/core/zod';
import { nameSchema } from '@/schemas';

const NAME_MAX_LENGTH = 64;

export const certNameSchema = nameSchema(
  'cert name',
  NAME_MAX_LENGTH,
);

export const certUrlSchema = z.url({
  protocol: /^https$/,
  error: 'Must be an https:// URL',
});
