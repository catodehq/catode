// Leaf module: certsPlugin.ts and restRoutes.ts both import from here, never from each other.
// restRoutes builds its body schema at module load; a cycle would leave the name schema undefined.
import { z } from '@/core/zod';

const NAME_MAX_LENGTH = 64;

export const certNameSchema = z
  .string()
  .min(1)
  .max(NAME_MAX_LENGTH)
  .regex(
    /^[a-zA-Z0-9](?:[a-zA-Z0-9_-]*[a-zA-Z0-9])?$/,
    'cert name must be alphanumeric, with `-` or `_` allowed in the middle',
  );
