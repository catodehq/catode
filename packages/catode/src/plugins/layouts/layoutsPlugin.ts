import type { Plugin } from '@/core/plugin';
import type { ResourceDescriptor } from '@/core/resource';
import { createReducer } from '@/core/storage';
import { z } from '@/core/zod';
import {
  areaNameSchema,
  layoutNameSchema,
  outputNameSchema,
} from '@/schemas';
import type {
  Area,
  Layout,
  LayoutsState,
} from './types';

const positionSchema = z.number().min(0).max(100);
const sizeSchema = z.number().min(1).max(100);

export const areaSchema = z.object({
  x: positionSchema,
  y: positionSchema,
  width: sizeSchema,
  height: sizeSchema,
  output: outputNameSchema,
});

// `output` defaults to the area key at the handler boundary (not as a Zod
// default — it depends on the key the area is stored under).
const areaInputSchema = areaSchema.extend({ output: outputNameSchema.optional() });

export const layoutSchema = z.object({
  name: layoutNameSchema,
  visible: z.boolean(),
  order: z.number(),
  areas: z.record(
    areaNameSchema,
    areaSchema,
  ),
});

export const layoutCreateSchema = z.object({
  name: layoutNameSchema,
  visible: z.boolean().optional(),
  order: z.number().optional(),
  areas: z.record(
    areaNameSchema,
    areaInputSchema,
  ).optional(),
});

export const layoutPatchSchema = layoutCreateSchema.omit({ name: true });

export const setAreaSchema = areaInputSchema.extend({
  layout: layoutNameSchema,
  area: areaNameSchema,
});

export const DEFAULT_LAYOUTS: LayoutsState = {
  main: {
    name: 'main',
    visible: true,
    order: 0,
    areas: {
      main: {
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        output: 'main',
      },
    },
  },
};

type AreaInput = z.infer<typeof areaInputSchema>;

function resolveArea(
  key: string,
  input: AreaInput,
): Area {
  return {
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    output: input.output ?? key,
  };
}

function resolveAreas(input: Record<string, AreaInput>): Record<string, Area> {
  return Object.fromEntries(Object.entries(input).map(([
    key,
    area,
  ]) => [
    key,
    resolveArea(
      key,
      area,
    ),
  ]));
}

export const layoutsResource: ResourceDescriptor = {
  name: 'layouts',
  slice: 'layouts',
  key: 'name',
  description: 'Stackable full-viewport layouts of positioned areas, each showing an output',
  keySchema: layoutNameSchema,
  commands: {
    create: 'layouts:create',
    update: 'layouts:update',
    delete: 'layouts:delete',
  },
  bodySchema: {
    create: layoutCreateSchema,
    update: layoutPatchSchema,
  },
};

export const layoutsPlugin: Plugin = {
  name: 'layouts',
  resources: [layoutsResource],
  rendererSlices: ['layouts'],

  onRegister(context) {
    const slice = context.store.register<LayoutsState>({
      name: 'layouts',
      initialState: DEFAULT_LAYOUTS,
      persistent: true,
      stateSchema: z.record(
        z.string(),
        layoutSchema,
      ),
      reducer: createReducer<LayoutsState>({
        'layouts:created': (
          state,
          layout,
        ) => {
          state[layout.name] = layout;
        },
        'layouts:updated': (
          state,
          layout,
        ) => {
          state[layout.name] = layout;
        },
        'layouts:deleted': (
          state,
          { name },
        ) => {
          delete state[name];
        },
      }),
    });

    const requireLayout = (name: string): Layout => {
      const existing = slice.get()[name];
      if (existing === undefined) {
        throw context.createError({
          name: 'LayoutNotFoundError',
          message: `Layout '${name}' not found`,
          metadata: { name },
        });
      }
      return existing;
    };

    context.commands.register({
      name: 'layouts:create',
      description: 'Create a new layout',
      schema: layoutCreateSchema,
      handler: (args) => {
        if (slice.get()[args.name] !== undefined) {
          throw context.createError({
            name: 'LayoutAlreadyExistsError',
            message: `Layout '${args.name}' already exists`,
            metadata: { name: args.name },
          });
        }
        const layout: Layout = {
          name: args.name,
          visible: args.visible ?? true,
          order: args.order ?? 0,
          areas: resolveAreas(args.areas ?? {}),
        };
        context.bus.emit(
          'layouts:created',
          layout,
        );
      },
    });

    context.commands.register({
      name: 'layouts:update',
      description: 'Update a layout (patch; name is immutable; `areas` replaces the whole record)',
      schema: z.object({
        name: layoutNameSchema,
        patch: layoutPatchSchema,
      }),
      handler: ({
        name,
        patch,
      }) => {
        const existing = requireLayout(name);
        const merged = layoutSchema.parse({
          ...existing,
          ...patch,
          areas: patch.areas === undefined
            ? existing.areas
            : resolveAreas(patch.areas),
        });
        context.bus.emit(
          'layouts:updated',
          merged,
        );
      },
    });

    context.commands.register({
      name: 'layouts:delete',
      description: 'Delete a layout',
      schema: z.object({ name: layoutNameSchema }),
      handler: ({ name }) => {
        requireLayout(name);
        context.bus.emit(
          'layouts:deleted',
          { name },
        );
      },
    });

    context.commands.register({
      name: 'layouts:show',
      description: 'Show a layout (set visible=true)',
      schema: z.object({ name: layoutNameSchema }),
      handler: ({ name }) => {
        const existing = requireLayout(name);
        if (existing.visible) {
          return;
        }
        context.bus.emit(
          'layouts:updated',
          {
            ...existing,
            visible: true,
          },
        );
      },
    });

    context.commands.register({
      name: 'layouts:hide',
      description: 'Hide a layout (set visible=false)',
      schema: z.object({ name: layoutNameSchema }),
      handler: ({ name }) => {
        const existing = requireLayout(name);
        if (!existing.visible) {
          return;
        }
        context.bus.emit(
          'layouts:updated',
          {
            ...existing,
            visible: false,
          },
        );
      },
    });

    context.commands.register({
      name: 'layouts:set-area',
      description: 'Create or replace one area of a layout',
      schema: setAreaSchema,
      handler: ({
        layout,
        area,
        ...input
      }) => {
        const existing = requireLayout(layout);
        context.bus.emit(
          'layouts:updated',
          {
            ...existing,
            areas: {
              ...existing.areas,
              [area]: resolveArea(
                area,
                input,
              ),
            },
          },
        );
      },
    });

    context.commands.register({
      name: 'layouts:delete-area',
      description: 'Remove one area from a layout',
      schema: z.object({
        layout: layoutNameSchema,
        area: areaNameSchema,
      }),
      handler: ({
        layout,
        area,
      }) => {
        const existing = requireLayout(layout);
        if (existing.areas[area] === undefined) {
          throw context.createError({
            name: 'LayoutAreaNotFoundError',
            message: `Area '${area}' not found in layout '${layout}'`,
            metadata: {
              layout,
              area,
            },
          });
        }
        const {
          [area]: _removed,
          ...areas
        } = existing.areas;
        context.bus.emit(
          'layouts:updated',
          {
            ...existing,
            areas,
          },
        );
      },
    });
  },
};
