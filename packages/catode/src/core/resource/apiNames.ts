import type { Plugin } from '@/core/plugin';

/** The path segments under the API root that the REST API serves for the core primitives. */
export const RESERVED_API_NAMES = [
  'changes',
  'commands',
  'queries',
  'resources',
  'settings',
] as const;

export type ReservedApiName = (typeof RESERVED_API_NAMES)[number];

/** The path segments under the API root a plugin takes: one per resource, and its own name when it adds routes. */
export function apiNames(plugin: Plugin): string[] {
  return [
    ...(plugin.resources ?? []).map((resource) => resource.name),
    ...(plugin.httpRoutes === undefined ? [] : [plugin.name]),
  ];
}
