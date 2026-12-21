// Leaf module — importing `z` from the barrel would form a cycle that leaves
// `z` undefined at plugin module-eval time. Import from here, never from 'zod'
// directly (except configSchema.ts files, which the build script imports via
// Node type-stripping and can't resolve @/ aliases).
export { z } from 'zod';
export type {
  ZodObject,
  ZodRawShape,
  ZodSchema,
  ZodType,
} from 'zod';
