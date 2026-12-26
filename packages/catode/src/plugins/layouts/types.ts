import type { z } from '@/core/zod';
import type {
  areaSchema,
  layoutCreateSchema,
  layoutPatchSchema,
  layoutSchema,
  setAreaSchema,
} from './layoutsPlugin';

export type Area = z.infer<typeof areaSchema>;

export type Layout = z.infer<typeof layoutSchema>;

export type LayoutsState = Record<string, Layout>;

export type LayoutInput = z.input<typeof layoutCreateSchema>;

export type LayoutPatch = z.input<typeof layoutPatchSchema>;

declare module '@catode/catode' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface EventMap {
    'layouts:created': Layout;
    'layouts:updated': Layout;
    'layouts:deleted': { name: string };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface CommandMap {
    'layouts:create': { args: LayoutInput };
    'layouts:update': {
      args: {
        name: string;
        patch: LayoutPatch;
      };
    };
    'layouts:delete': { args: { name: string } };
    'layouts:show': { args: { name: string } };
    'layouts:hide': { args: { name: string } };
    'layouts:set-area': { args: z.input<typeof setAreaSchema> };
    'layouts:delete-area': {
      args: {
        layout: string;
        area: string;
      };
    };
  }
}

declare module '@catode/catode/wire' {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface RendererStateMap {
    layouts: LayoutsState;
  }
}
