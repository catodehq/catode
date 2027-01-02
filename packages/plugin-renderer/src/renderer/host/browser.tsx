import type { RendererConfig } from '@/config';
import type {
  ChannelSurfaceProps,
  Host,
  WebviewElement,
} from './types';

export const DEFAULT_CONFIG: RendererConfig = {
  bridgeUrl: 'ws://127.0.0.1:5100/',
  rendererName: 'main',
  reconnectMs: 1000,
  fullscreen: false,
  kiosk: false,
  width: 1920,
  height: 1080,
  devtools: false,
  splash: true,
};

function BrowserSurface(props: ChannelSurfaceProps) {
  return (
    <iframe
      ref={(node) => props.ref(augmentIframeAsWebview(node))}
      class={props.class}
      src={props.src}
      style="width: 100%; height: 100%; border: none; display: block;"
    />
  );
}

type AugmentedIframe = HTMLIFrameElement & WebviewElement;

function augmentIframeAsWebview(iframe: HTMLIFrameElement): HTMLIFrameElement {
  const augmented = iframe as AugmentedIframe;
  augmented.executeJavaScript = async (): Promise<unknown> => undefined;
  augmented.insertCSS = async (): Promise<string> => '';
  augmented.reloadIgnoringCache = (): void => {
    // Setting src to the same value is a no-op; round-trip through about:blank forces a reload.
    const current = iframe.src;
    iframe.src = 'about:blank';
    iframe.src = current;
  };
  augmented.reload = augmented.reloadIgnoringCache;
  augmented.openDevTools = (): void => {};
  augmented.isLoading = (): boolean => false;

  iframe.addEventListener(
    'load',
    () => {
      iframe.dispatchEvent(new Event('did-start-loading'));
      iframe.dispatchEvent(new Event('dom-ready'));
      iframe.dispatchEvent(new Event('did-finish-load'));
      iframe.dispatchEvent(new Event('did-stop-loading'));
    },
  );
  iframe.addEventListener(
    'error',
    () => {
      const event = new Event('did-fail-load') as Event & {
        errorCode: number;
        errorDescription: string;
        isMainFrame: boolean;
      };
      event.errorCode = -2;
      event.errorDescription = 'FAILED';
      event.isMainFrame = true;
      iframe.dispatchEvent(event);
    },
  );

  return iframe;
}

/** A plain browser, for development: a channel is an `<iframe>`, and nothing can be injected into it. */
export function createBrowserHost(): Host {
  return {
    kind: 'browser',
    config: DEFAULT_CONFIG,
    channelsBelowPage: false,
    ChannelSurface: BrowserSurface,
  };
}
