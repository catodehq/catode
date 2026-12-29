import type {
  Plugin,
  PluginContext,
  PluginRoutes,
} from './types';

/** Every plugin's `httpRoutes` as a function of the scope alone: it runs with the context of the plugin that declared it. */
export const bindPluginRoutes = (
  plugins: readonly Plugin[],
  contextFor: (plugin: Plugin) => PluginContext,
): PluginRoutes[] => plugins
  .filter((plugin) => plugin.httpRoutes !== undefined)
  .map((plugin) => ({
    plugin: plugin.name,
    mount: (app) => plugin.httpRoutes?.(
      app,
      contextFor(plugin),
    ),
  }));
