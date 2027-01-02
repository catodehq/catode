import {
  onCleanup,
  onMount,
} from 'solid-js';
import { host } from '@/renderer/env';

const EVENT_MAP = {
  onLoadCommit: 'load-commit',
  onDidFinishLoad: 'did-finish-load',
  onDidFailLoad: 'did-fail-load',
  onDidFrameFinishLoad: 'did-frame-finish-load',
  onDidStartLoading: 'did-start-loading',
  onDidStopLoading: 'did-stop-loading',
  onDidAttach: 'did-attach',
  onDomReady: 'dom-ready',
  onPageTitleUpdated: 'page-title-updated',
  onPageFaviconUpdated: 'page-favicon-updated',
  onEnterHtmlFullScreen: 'enter-html-full-screen',
  onLeaveHtmlFullScreen: 'leave-html-full-screen',
  onConsoleMessage: 'console-message',
  onFoundInPage: 'found-in-page',
  onWillNavigate: 'will-navigate',
  onWillFrameNavigate: 'will-frame-navigate',
  onDidStartNavigation: 'did-start-navigation',
  onDidRedirectNavigation: 'did-redirect-navigation',
  onDidNavigate: 'did-navigate',
  onDidFrameNavigate: 'did-frame-navigate',
  onDidNavigateInPage: 'did-navigate-in-page',
  onClose: 'close',
  onIpcMessage: 'ipc-message',
  onRenderProcessGone: 'render-process-gone',
  onDestroyed: 'destroyed',
  onMediaStartedPlaying: 'media-started-playing',
  onMediaPaused: 'media-paused',
  onDidChangeThemeColor: 'did-change-theme-color',
  onUpdateTargetUrl: 'update-target-url',
  onContextMenu: 'context-menu',
  onDevToolsOpenUrl: 'devtools-open-url',
  onDevToolsSearchQuery: 'devtools-search-query',
  onDevToolsOpened: 'devtools-opened',
  onDevToolsClosed: 'devtools-closed',
  onDevToolsFocused: 'devtools-focused',
} as const;

type EventHandlerProps = {
  [K in keyof typeof EVENT_MAP]?: (event: Event) => void;
};

export type Props = EventHandlerProps & {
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
  webpreferences?: Record<string, boolean> | undefined;
  ref?: HTMLElement | ((element: HTMLElement) => void);
};

export function WebView(props: Props) {
  let element: HTMLElement | undefined;

  onMount(() => {
    if (element === undefined) {
      return;
    }
    const node = element;
    const cleanup: Array<() => void> = [];
    for (const propName in EVENT_MAP) {
      const key = propName as keyof typeof EVENT_MAP;
      const eventName = EVENT_MAP[key];
      const listener = (event: Event): void => {
        const handler = props[key];
        if (handler !== undefined) {
          handler(event);
        }
      };
      node.addEventListener(
        eventName,
        listener,
      );
      cleanup.push(() => node.removeEventListener(
        eventName,
        listener,
      ));
    }
    onCleanup(() => {
      for (const fn of cleanup) {
        fn();
      }
    });
  });

  const webPreferencesAttr = (): string | undefined => {
    const prefs = props.webpreferences;
    if (prefs === undefined) {
      return undefined;
    }
    const parts = Object.entries(prefs).map(([
      key,
      value,
    ]) => `${key}=${value ? 'yes' : 'no'}`);
    return parts.length > 0 ? parts.join(', ') : undefined;
  };

  const attachRef = (node: HTMLElement): void => {
    element = node;
    if (typeof props.ref === 'function') {
      props.ref(node);
    }
  };

  return (
    <host.ChannelSurface
      ref={attachRef}
      class={props.class}
      src={props.src}
      preload={props.preload}
      partition={props.partition}
      useragent={props.useragent}
      httpreferrer={props.httpreferrer}
      disablewebsecurity={props.disablewebsecurity}
      allowpopups={props.allowpopups}
      nodeintegration={props.nodeintegration}
      plugins={props.plugins}
      webpreferences={webPreferencesAttr()}
    />
  );
}
