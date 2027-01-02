import type {
  PostToNative,
  SurfaceEvent,
  SurfaceEventMessage,
  SurfaceState,
} from './protocol';

export type SurfaceHandle = {
  /** Sent only when it differs from what was sent last. */
  set(state: SurfaceState): void;
  execute(code: string): void;
  insertCSS(css: string): void;
  reload(): void;
  close(): void;
};

export type Surfaces = {
  open(onEvent: (event: SurfaceEvent) => void): SurfaceHandle;
  /** Hands an event to the surface it is for. One for a closed surface is dropped. */
  dispatch(message: SurfaceEventMessage): void;
};

export function createSurfaces(post: PostToNative): Surfaces {
  const listeners = new Map<number, (event: SurfaceEvent) => void>();
  let lastId = 0;

  return {
    open(onEvent) {
      lastId += 1;
      const id = lastId;
      let sent: string | null = null;
      let closed = false;
      listeners.set(
        id,
        onEvent,
      );

      const postIfShown = (message: Parameters<PostToNative>[0]): void => {
        // Before the first `set` the app has no view for this id, and after `close` no more.
        if (sent !== null && !closed) {
          post(message);
        }
      };

      return {
        set(state) {
          if (closed) {
            return;
          }
          const next = JSON.stringify(state);
          if (next === sent) {
            return;
          }
          sent = next;
          post({
            type: 'surface:set',
            id,
            ...state,
          });
        },
        execute(code) {
          postIfShown({
            type: 'surface:execute',
            id,
            code,
          });
        },
        insertCSS(css) {
          postIfShown({
            type: 'surface:execute',
            id,
            code: insertCssCode(css),
          });
        },
        reload() {
          postIfShown({
            type: 'surface:reload',
            id,
          });
        },
        close() {
          if (closed) {
            return;
          }
          listeners.delete(id);
          if (sent !== null) {
            post({
              type: 'surface:remove',
              id,
            });
          }
          closed = true;
        },
      };
    },
    dispatch(message) {
      const {
        type: _type,
        id,
        ...event
      } = message;
      listeners.get(id)?.(event);
    },
  };
}

/** A constructed sheet, not a `<style>` element: a page's Content-Security-Policy does not apply to it. */
export function insertCssCode(css: string): string {
  return `(() => { const sheet = new CSSStyleSheet(); sheet.replaceSync(${JSON.stringify(css)}); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; })();`;
}
