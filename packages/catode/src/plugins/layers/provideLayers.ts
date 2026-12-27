import { isDeepStrictEqual } from 'node:util';
import { contentUrl } from '@/core/content';
import type { PluginContext } from '@/core/plugin';
import { describeIssues } from '@/core/utils';
import { z } from '@/core/zod';
import { layerDefinitionSchema } from './schemas';
import type {
  LayerDefinition,
  LayersState,
} from './types';

const definitionsSchemaFor = (plugin: string) => z.array(layerDefinitionSchema.transform((
  definition,
  ctx,
) => {
  if (definition.page === undefined) {
    return definition;
  }
  const page = contentUrl(
    plugin,
    definition.page,
  );
  if (page === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['page'],
      message: `'${definition.page}' is not a path relative to the plugin's own content, like 'banner/'`,
    });
    return z.NEVER;
  }
  return {
    ...definition,
    page,
  };
})).superRefine((
  definitions,
  ctx,
) => {
  const seen = new Set<string>();
  for (const [
    index,
    { name },
  ] of definitions.entries()) {
    if (seen.has(name)) {
      ctx.addIssue({
        code: 'custom',
        path: [
          index,
          'name',
        ],
        message: `Duplicate layer name '${name}'`,
      });
    }
    seen.add(name);
  }
});

/**
 * Draws `layers` above the layouts on every display, as `<plugin name>:<layer name>`.
 * The list is the plugin's complete set: each call replaces what the plugin provided
 * before, and a layer that is left out is removed. Call it in `onStart` or later,
 * from a plugin that lists `layers` in its `dependencies`.
 */
export function provideLayers(
  context: PluginContext,
  layers: readonly LayerDefinition[],
): void {
  const provider = context.pluginName;
  const result = definitionsSchemaFor(provider).safeParse(layers);
  if (!result.success) {
    throw context.createError({
      name: 'ProvidedLayersInvalidError',
      message: `Plugin '${provider}' provides invalid layers: ${describeIssues(result.error)}`,
      cause: result.error,
    });
  }

  const provided: LayersState = Object.fromEntries(result.data.map((definition) => {
    const name = `${provider}:${definition.name}`;
    return [
      name,
      {
        ...definition,
        name,
        provider,
      },
    ];
  }));

  const current = Object.entries(context.store.slice<LayersState>('layers').get())
    .filter(([
      , layer,
    ]) => layer.provider === provider);
  if (isDeepStrictEqual(
    Object.fromEntries(current),
    provided,
  )) {
    return;
  }
  context.bus.emit(
    'layers:provided',
    {
      provider,
      layers: provided,
    },
  );
}
