import type {
  Plugin,
  QueryMap,
} from '@catode/catode';

// Compiles only while the entries built-in plugins add reach a plugin that imports nothing but `@catode/catode`.
export const builtInRendererSlice: NonNullable<Plugin['rendererSlices']>[number] = 'channels';
export const builtInQuery: keyof QueryMap = 'channels:get';
