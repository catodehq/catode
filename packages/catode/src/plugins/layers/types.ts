import type { PluginContext } from '@/core/plugin';
import type { z } from '@/core/zod';
import type { RendererStateMap } from '@catode/catode/wire';
import type {
  LAYER_LEVELS,
  layerDefinitionSchema,
} from './schemas';

export type LayerLevel = typeof LAYER_LEVELS[number];

/**
 * What a provider passes in: the name without a prefix, and either `page`, a URL
 * relative to the content the plugin mounts, or `channel`, the name of a channel.
 */
export type LayerDefinition = z.input<typeof layerDefinitionSchema>;

/** A layer every renderer draws, as long as its plugin provides it. Its name is `<plugin>:<name>`. */
export type Layer = z.output<typeof layerDefinitionSchema> & { provider: string };

export type LayersState = Record<string, Layer>;

/**
 * What a renderer posts to a layer's page, when the page has loaded and on every change:
 * the layer's variables, and each slice the layer names that the gateway sends to renderers.
 */
export type LayerPageMessage = {
  variables: Record<string, unknown>;
  state: Partial<RendererStateMap>;
};

export type LayersMethods = {
  /**
   * Draws `layers` above the layouts on every display, as `<plugin name>:<layer name>`.
   * The list is the plugin's complete set: each call replaces what the plugin provided
   * before, and a layer that is left out is removed. `context` is the calling plugin's own.
   */
  provide: (
    context: PluginContext,
    layers: readonly LayerDefinition[],
  ) => void;
};

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'layers:provided': {
      provider: string;
      layers: LayersState;
    };
  }

  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface MethodMap {
    layers: LayersMethods;
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface RendererStateMap {
    layers: LayersState;
  }
}
