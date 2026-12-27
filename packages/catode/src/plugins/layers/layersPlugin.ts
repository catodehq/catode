import type { Plugin } from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { layerRefSchema } from './schemas';
import type { LayersState } from './types';

export const layersResource: ResourceDescriptor = {
  name: 'layers',
  slice: 'layers',
  key: 'name',
  description: 'What plugins draw above the layouts on every display',
  keySchema: layerRefSchema,
};

export const layersPlugin: Plugin = {
  name: 'layers',
  resources: [layersResource],
  rendererSlices: ['layers'],

  onRegister(context) {
    context.store.register<LayersState>({
      name: 'layers',
      initialState: {},
      persistent: false,
      reducer: createReducer<LayersState>({
        'layers:provided': (
          state,
          {
            provider,
            layers,
          },
        ) => {
          for (const [
            name,
            layer,
          ] of Object.entries(state)) {
            if (layer.provider === provider) {
              delete state[name];
            }
          }
          Object.assign(
            state,
            layers,
          );
        },
      }),
    });
  },
};
