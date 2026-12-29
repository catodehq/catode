import { isDeepStrictEqual } from 'node:util';
import { contentUrl } from '@/core/content';
import type { PluginContext } from '@/core/plugin';
import {
  providedBy,
  uniqueNames,
} from '@/core/provided';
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
})).superRefine(uniqueNames('layer'));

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

  const previous = providedBy(
    context.store.slice<LayersState>('layers').get(),
    provider,
  );
  if (isDeepStrictEqual(
    previous,
    provided,
  )) {
    return;
  }
  warnOfSlicesKeptFromRenderers(
    context,
    provided,
    previous,
  );
  context.bus.emit(
    'layers:provided',
    {
      provider,
      layers: provided,
    },
  );
}

function warnOfSlicesKeptFromRenderers(
  context: PluginContext,
  layers: LayersState,
  previous: Readonly<Record<string, { readonly slices?: readonly string[] | undefined }>>,
): void {
  const sent = new Set<string>(context.plugins.flatMap((plugin) => plugin.rendererSlices ?? []));
  const kept = new Set(context.store.getSliceNames().filter((slice) => !sent.has(slice)));
  for (const layer of Object.values(layers)) {
    for (const slice of layer.slices ?? []) {
      if (kept.has(slice) && previous[layer.name]?.slices?.includes(slice) !== true) {
        context.logger.warn(
          {
            layer: layer.name,
            slice,
          },
          'layer names a slice that renderers do not receive; list the slice in `rendererSlices` of the plugin that owns it',
        );
      }
    }
  }
}
