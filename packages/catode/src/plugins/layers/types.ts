import type { z } from '@/core/zod';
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

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'layers:provided': {
      provider: string;
      layers: LayersState;
    };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface RendererStateMap {
    layers: LayersState;
  }
}
