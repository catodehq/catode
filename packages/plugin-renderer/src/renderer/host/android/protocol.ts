import type { Frame } from '@/renderer/placement';

/*
 * What the renderer page and the Android app say to each other. The app draws every channel as a
 * view of its own below the page, which is transparent where a channel is. Each message is one
 * JSON text, sent through the object the app adds to the page as `window.catodeAndroid`.
 */

export type SurfaceState = {
  url: string;
  frame: Frame;
  /**
   * Compared element by element; the greater one is on top, and of two where one starts with the
   * other, the shorter is below. Of two surfaces with the same order, the one with the greater id
   * is on top.
   */
  order: number[];
  hidden: boolean;
};

/** Creates the surface when the id is new. It loads `url` when that is new or has changed. */
export type SetSurface = SurfaceState & {
  type: 'surface:set';
  id: number;
};

export type RemoveSurface = {
  type: 'surface:remove';
  id: number;
};

/** Loads the URL again, not from the cache. After `render-process-gone`, in a new view. */
export type ReloadSurface = {
  type: 'surface:reload';
  id: number;
};

/** Runs in the main frame of the page the surface shows. */
export type ExecuteInSurface = {
  type: 'surface:execute';
  id: number;
  code: string;
};

/** The certificates a page may have although no authority signed them, each as `sha256/<base64>`. */
export type TrustCerts = {
  type: 'trusted-certs';
  fingerprints: string[];
};

/** Answered with `captured`. */
export type Capture = { type: 'capture' };

export type Restart = { type: 'restart' };

export type ToNative = SetSurface | RemoveSurface | ReloadSurface | ExecuteInSurface | TrustCerts | Capture | Restart;

export type FailedLoad = {
  event: 'did-fail-load';
  /** As Chromium names it, with or without `net::ERR_` in front: `net::ERR_CONNECTION_REFUSED`. */
  errorDescription: string;
  isMainFrame: boolean;
};

export type SurfaceEvent = { event: 'dom-ready' | 'did-finish-load' | 'render-process-gone' } | FailedLoad;

export type SurfaceEventMessage = SurfaceEvent & {
  type: 'surface:event';
  id: number;
};

/** The screen with all that is on it, as a base64-encoded PNG. */
export type Captured = {
  type: 'captured';
  png: string;
};

export type FromNative = SurfaceEventMessage | Captured;

/** What `WebViewCompat.addWebMessageListener` adds to the page. */
export type NativePort = {
  postMessage(data: string): void;
  onmessage: ((event: { data: string }) => void) | null;
};

export type PostToNative = (message: ToNative) => void;
