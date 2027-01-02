import type { Component } from 'solid-js';
import type { RendererConfig } from '@/config';
import type {
  WSClientMessage,
  WSMessage,
} from '@catode/catode/wire';

/** What a channel's element can do, whatever draws it. */
export type WebviewElement = HTMLElement & {
  src: string;
  reload(): void;
  reloadIgnoringCache(): void;
  executeJavaScript(code: string): Promise<unknown>;
  insertCSS(css: string): Promise<string>;
  openDevTools(): void;
  isLoading(): boolean;
};

export type ChannelSurfaceProps = {
  class?: string | undefined;
  src?: string | undefined;
  preload?: string | undefined;
  partition?: string | undefined;
  useragent?: string | undefined;
  httpreferrer?: string | undefined;
  disablewebsecurity?: boolean | undefined;
  allowpopups?: boolean | undefined;
  nodeintegration?: boolean | undefined;
  plugins?: boolean | undefined;
  /** Already in the form of the `webpreferences` attribute. */
  webpreferences?: string | undefined;
  /** Given the element the load events are dispatched on, which is also a `WebviewElement`. */
  ref: (element: HTMLElement) => void;
};

export type SendToBridge = (message: WSClientMessage) => void;

/** What differs between the places the renderer runs in. */
export type Host = {
  kind: 'electron' | 'android' | 'browser';
  config: RendererConfig | null;
  /**
   * The channels are drawn below all of the page, whatever the page's own stacking says, and show
   * through where the page draws nothing.
   */
  channelsBelowPage: boolean;
  /** Draws one channel. A host may ignore the properties it has no use for. */
  ChannelSurface: Component<ChannelSurfaceProps>;
  /**
   * Given every message of the bridge, also those the renderer handles itself. For a host with no
   * process of its own on the bridge: Electron's main process has one, and answers there.
   */
  onBridgeMessage?: (message: WSMessage, send: SendToBridge) => void;
};
