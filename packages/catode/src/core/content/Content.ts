import type { HttpServer } from '@/core/http';
import { createError } from '@/lib/errors';

/** Adds a plugin's routes to `app`, whose root is the plugin's own content path. */
export type ContentRoutes = (app: HttpServer) => void | Promise<void>;

export type PluginContentApi = {
  /**
   * Serves these routes to renderers under `/content/<plugin name>/`, for channels
   * with a relative URL. Call it in `onRegister`. The routes are public: a page
   * cannot send the renderer's token with every image and script it loads.
   */
  mount: (routes: ContentRoutes) => void;
  mounts: () => ReadonlyMap<string, ContentRoutes>;
};

/** Relative to the bridge's own URL, which only the renderer knows. */
export function contentPath(plugin: string): string {
  return `content/${plugin}/`;
}

const PLACEHOLDER_ORIGIN = 'http://bridge.invalid';

/**
 * `url`, relative to the content the plugin mounts, as a path relative to the bridge.
 * `undefined` when it is a full URL or leaves the plugin's own content.
 */
export function contentUrl(
  plugin: string,
  url: string,
): string | undefined {
  const root = `${PLACEHOLDER_ORIGIN}/${contentPath(plugin)}`;
  if (!URL.canParse(
    url,
    root,
  )) {
    return undefined;
  }
  const { href } = new URL(
    url,
    root,
  );
  return href.startsWith(root) ? href.slice(PLACEHOLDER_ORIGIN.length + 1) : undefined;
}

export class Content {
  private readonly routesByPlugin = new Map<string, ContentRoutes>();
  private isSealed = false;

  /** After this a mount is refused, because the server that serves it may be running already. */
  seal(): void {
    this.isSealed = true;
  }

  forPlugin(plugin: string): PluginContentApi {
    return {
      mount: (routes) => this.mount(
        plugin,
        routes,
      ),
      mounts: () => this.routesByPlugin,
    };
  }

  private mount(
    plugin: string,
    routes: ContentRoutes,
  ): void {
    const problem = this.isSealed
      ? 'after startup began; mount it in onRegister'
      : this.routesByPlugin.has(plugin)
        ? 'twice; mount one function that adds every route'
        : undefined;
    if (problem !== undefined) {
      throw createError({
        name: 'ContentMountError',
        component: `plugin:${plugin}`,
        message: `Plugin '${plugin}' mounts content ${problem}`,
        metadata: { plugin },
      });
    }
    this.routesByPlugin.set(
      plugin,
      routes,
    );
  }
}
