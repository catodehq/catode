import type {
  CommandMap,
  CommandResult,
  LayerDefinition,
  MethodMap,
  Plugin,
  QueryMap,
} from '@catode/catode';

// Compiles only while the entries built-in plugins add reach a plugin that imports nothing but `@catode/catode`.
export const builtInRendererSlice: NonNullable<Plugin['rendererSlices']>[number] = 'channels';
export const builtInCommand: keyof CommandMap = 'outputs:display';
export const builtInCommandResult: CommandResult<'notifications:show'> = { id: 'a' };
export const builtInQuery: keyof QueryMap = 'channels:get';
export const builtInMethod: keyof MethodMap = 'channels';
export const builtInLayer: LayerDefinition = {
  name: 'a',
  page: 'index.html',
};
