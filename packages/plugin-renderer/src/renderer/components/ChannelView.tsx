import {
  AbortedError,
  getErrorByCode,
} from 'chromium-net-errors';
import {
  createEffect,
  For,
  on,
  onCleanup,
} from 'solid-js';
import {
  createStore,
  produce,
} from 'solid-js/store';
import { resolveContentUrl } from '@/bridgeUrl';
import { bridgeUrl } from '@/renderer/env';
import {
  createChannelError,
  wrapChromiumError,
} from '@/renderer/errors';
import type { ChannelError } from '@/renderer/errors';
import type { WebviewElement } from '@/renderer/globals';
import { state } from '@/renderer/store';
import type { Channel } from '@catode/catode/wire';
import { retryDelayMs } from './retryDelay';
import { WebView } from './WebView';

export type Props = {
  channel: Channel;
  /** Set on top of the channel's own variables; a key here wins. */
  variables?: Record<string, unknown> | undefined;
  /** The output whose refresh reloads this view. */
  sourceOutput?: string;
  /** Not called for a load that follows a failure: what `onFailed` reported stays until `onLoaded`. */
  onStartedLoading?: (channelName: string) => void;
  onLoaded?: (channelName: string) => void;
  /** A load that failed or a page that crashed. The view loads the channel again by itself. */
  onFailed?: (channelName: string, error: ChannelError) => void;
  showScrollbar?: boolean;
  loadTimeoutMs?: number;
  class?: string;
};

const DEFAULT_LOAD_TIMEOUT_MS = 30_000;

type Entry = {
  channel: Channel;
  /** What the webview was told to load. The channel's own URL can have changed since. */
  url: string;
};

const entryOf = (channel: Channel): Entry => ({
  channel,
  url: channel.url,
});

export function ChannelView(props: Props) {
  const [
    stack,
    setStack,
  ] = createStore<{ list: Entry[] }>({
    list: [entryOf(props.channel)],
  });
  let currentName = props.channel.name;
  let previousName: string | null = null;
  let loaded = false;
  let errorTimer: ReturnType<typeof setTimeout> | null = null;
  let failuresInARow = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  const webviews = new Map<string, WebviewElement>();

  const clearErrorTimer = (): void => {
    if (errorTimer !== null) {
      clearTimeout(errorTimer);
      errorTimer = null;
    }
  };

  const startErrorTimer = (name: string): void => {
    clearErrorTimer();
    const timeoutMs = props.loadTimeoutMs ?? DEFAULT_LOAD_TIMEOUT_MS;
    errorTimer = setTimeout(
      () => {
        if (loaded) {
          return;
        }
        loaded = true;
        handleFailure(
          name,
          createChannelError({
            name: 'ChannelTimeoutError',
            message: `Channel '${name}' load timed out`,
            description: 'ERR_TIMEOUT',
          }),
        );
      },
      timeoutMs,
    );
  };

  const cleanupOldChannels = (keepName: string | null): void => {
    for (const name of webviews.keys()) {
      if (name !== keepName) {
        webviews.delete(name);
      }
    }
    setStack(
      'list',
      produce((list) => {
        const survivor = list.find((entry) => entry.channel.name === keepName);
        list.length = 0;
        if (survivor !== undefined) {
          list.push(survivor);
        }
      }),
    );
  };

  const revertChannel = (): void => {
    if (previousName === null) {
      return;
    }
    currentName = previousName;
    previousName = null;
    cleanupOldChannels(currentName);
  };

  const variables = (): Record<string, unknown> => ({
    ...props.channel.variables,
    ...props.variables,
  });

  const injectScripts = (
    webview: WebviewElement,
    channel: Channel,
    pageVariables: Record<string, unknown>,
  ): void => {
    if (props.showScrollbar !== true) {
      void webview.insertCSS('html { overflow: scroll; overflow-x: hidden; } ::-webkit-scrollbar { width: 0; background: transparent; }');
    }
    if (channel.css !== undefined && channel.css.length > 0) {
      void webview.insertCSS(channel.css);
    }
    // Block pages from forcing the renderer fullscreen — kiosk has its own
    // fullscreen state, channels should not interfere.
    void webview.executeJavaScript(`(() => {
        let el = null;
        Element.prototype.requestFullscreen = function () { el = this; document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve(); };
        document.exitFullscreen = function () { el = null; document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve(); };
        Object.defineProperty(document, 'fullscreenElement', { get: () => el });
        Element.prototype.webkitRequestFullscreen = Element.prototype.requestFullscreen;
        document.webkitExitFullscreen = document.exitFullscreen;
        Object.defineProperty(document, 'webkitFullscreenElement', { get: () => el });
      })();`);
    if (channel.script !== undefined && channel.script.length > 0) {
      void webview.executeJavaScript(channel.script);
    }
    sendChannelUpdate(
      webview,
      pageVariables,
    );
  };

  const sendChannelUpdate = (
    webview: WebviewElement,
    pageVariables: Record<string, unknown>,
  ): void => {
    void webview.executeJavaScript(`(typeof window.onChannelUpdate === 'function') && window.onChannelUpdate(${JSON.stringify({ variables: pageVariables })});`);
  };

  // `variables()` belong to the wanted channel; the page that is showing can be the one before it.
  const sendVariablesToShownPage = (): void => {
    const webview = webviews.get(currentName);
    if (webview === undefined || !loaded || currentName !== props.channel.name) {
      return;
    }
    sendChannelUpdate(
      webview,
      variables(),
    );
  };

  const handleSuccess = (name: string): void => {
    clearErrorTimer();
    previousName = null;
    failuresInARow = 0;
    cleanupOldChannels(name);
    props.onLoaded?.(name);
    const webview = webviews.get(name);
    if (webview === undefined) {
      return;
    }
    const entry = entryFor(name);
    if (entry === undefined) {
      return;
    }
    injectScripts(
      webview,
      entry.channel,
      variables(),
    );
  };

  const handleFailure = (
    name: string,
    error: ChannelError,
  ): void => {
    clearErrorTimer();
    revertChannel();
    failuresInARow += 1;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(
      loadAgain,
      retryDelayMs(failuresInARow),
    );
    props.onFailed?.(
      name,
      error,
    );
  };

  const beginLoad = (name: string): void => {
    loaded = false;
    startErrorTimer(name);
    if (failuresInARow === 0) {
      props.onStartedLoading?.(name);
    }
  };

  const entryFor = (name: string): Entry | undefined => stack.list.find((entry) => entry.channel.name === name);

  const navigate = (channel: Channel): void => {
    setStack(
      'list',
      (entry) => entry.channel.name === channel.name,
      'url',
      channel.url,
    );
    beginLoad(channel.name);
  };

  const show = (channel: Channel): void => {
    const shownName = loaded ? currentName : previousName;
    cleanupOldChannels(shownName);
    currentName = channel.name;
    if (shownName === channel.name) {
      previousName = null;
      if (entryFor(channel.name)?.url !== channel.url) {
        navigate(channel);
        return;
      }
      loaded = true;
      clearErrorTimer();
      props.onLoaded?.(channel.name);
      sendVariablesToShownPage();
      return;
    }
    previousName = shownName;
    setStack(
      'list',
      produce((list) => {
        list.push(entryOf(channel));
      }),
    );
    beginLoad(channel.name);
  };

  const reload = (): void => {
    const webview = webviews.get(currentName);
    if (webview === undefined) {
      return;
    }
    beginLoad(currentName);
    webview.reloadIgnoringCache();
  };

  const loadAgain = (): void => {
    clearTimeout(retryTimer);
    if (props.channel.name === currentName) {
      reload();
      return;
    }
    show(props.channel);
  };

  const handleDomReady = (name: string): void => {
    if (name !== currentName) {
      return;
    }
    if (loaded) {
      return;
    }
    loaded = true;
    handleSuccess(name);
  };

  const handleFinishedLoading = (name: string): void => {
    if (name !== currentName) {
      return;
    }
    if (loaded) {
      return;
    }
    loaded = true;
    handleSuccess(name);
  };

  type FailLoadEvent = Event & {
    errorCode: number;
    errorDescription: string;
    isMainFrame?: boolean;
  };

  const handleFailedLoading = (
    name: string,
    rawEvent: Event,
  ): void => {
    if (name !== currentName) {
      return;
    }
    if (loaded) {
      return;
    }
    const event = rawEvent as FailLoadEvent;
    const NetError = getErrorByCode(event.errorCode);
    if (NetError === AbortedError) { // ERR_ABORTED fires on every navigation away
      return;
    }
    if (event.isMainFrame === false) { // sub-frame failures aren't fatal
      return;
    }
    loaded = true;
    handleFailure(
      name,
      wrapChromiumError(new NetError()),
    );
  };

  const handleCrashed = (name: string): void => {
    if (name !== currentName) {
      return;
    }
    loaded = true;
    handleFailure(
      name,
      createChannelError({
        name: 'ChannelCrashedError',
        message: `Channel '${name}' renderer process crashed`,
        description: 'ERR_RENDER_PROCESS_GONE',
      }),
    );
  };

  let wantedName = props.channel.name;
  let wantedUrl = props.channel.url;

  // One effect for all three: as two, the new channel's variables could reach the old channel's page before the switch.
  createEffect(on(
    [
      () => props.channel.name,
      () => props.channel.url,
      () => JSON.stringify(variables()),
    ],
    ([
      name,
      url,
    ]) => {
      if (name === wantedName && url === wantedUrl) {
        sendVariablesToShownPage();
        return;
      }
      const hasItsWebview = name === wantedName && name === currentName;
      wantedName = name;
      wantedUrl = url;
      clearTimeout(retryTimer);
      failuresInARow = 0;
      if (hasItsWebview) {
        navigate(props.channel);
        return;
      }
      show(props.channel);
    },
    { defer: true },
  ));

  createEffect(on(
    () => (props.sourceOutput === undefined ? 0 : state.refreshTicks[props.sourceOutput] ?? 0),
    loadAgain,
    { defer: true },
  ));

  beginLoad(currentName);
  onCleanup(() => {
    clearErrorTimer();
    clearTimeout(retryTimer);
  });

  return (
    <For each={stack.list}>
      {(entry) => (
        <WebView
          class={props.class}
          src={resolveContentUrl(
            entry.url,
            bridgeUrl,
          )}
          partition="persist:catode"
          nodeintegration={entry.channel.privileged ?? false}
          ref={(element) => {
            webviews.set(
              entry.channel.name,
              element as WebviewElement,
            );
          }}
          onDomReady={() => handleDomReady(entry.channel.name)}
          onDidFinishLoad={() => handleFinishedLoading(entry.channel.name)}
          onDidFailLoad={(event) => handleFailedLoading(
            entry.channel.name,
            event,
          )}
          onRenderProcessGone={() => handleCrashed(entry.channel.name)}
        />
      )}
    </For>
  );
}
