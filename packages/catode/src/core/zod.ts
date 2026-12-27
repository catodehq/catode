// Leaf module — importing `z` from the barrel would form a cycle that leaves
// `z` undefined at plugin module-eval time. Import from here, never from 'zod'
// directly (except configSchema.ts files, which the build script imports via
// Node type-stripping and can't resolve @/ aliases).
import { z } from 'zod';

// Zod's own message for a required value that is not there is "Invalid input: expected string, received undefined".
z.config({ customError: (issue) => (issue.code === 'invalid_type' && issue.input === undefined ? 'Required' : undefined) });

export { z };
export type {
  ZodObject,
  ZodRawShape,
  ZodSchema,
  ZodType,
} from 'zod';
