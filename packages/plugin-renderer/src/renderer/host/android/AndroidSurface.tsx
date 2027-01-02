import {
  createEffect,
  onCleanup,
} from 'solid-js';
import type { Component } from 'solid-js';
import type {
  ChannelSurfaceProps,
  WebviewElement,
} from '@/renderer/host/types';
import { usePlacement } from '@/renderer/PlacementScope';
import { failLoadDetails } from './failLoad';
import type { SurfaceEvent } from './protocol';
import type {
  SurfaceHandle,
  Surfaces,
} from './surfaces';

/**
 * An empty element where the channel is. The app draws the channel below the page, so what the page
 * draws over this element is over the channel. Where the view goes comes from the placement scopes
 * around it, not from measuring this element.
 */
export function createAndroidSurface(surfaces: Surfaces): Component<ChannelSurfaceProps> {
  return function AndroidSurface(props: ChannelSurfaceProps) {
    const placement = usePlacement();
    let element: HTMLElement | undefined;

    const handle = surfaces.open((event) => {
      element?.dispatchEvent(toDomEvent(event));
    });
    onCleanup(handle.close);

    createEffect(() => {
      const {
        frame,
        order,
        hidden,
      } = placement();
      handle.set({
        url: props.src ?? 'about:blank',
        frame,
        order,
        hidden,
      });
    });

    return (
      <div
        class={props.class}
        ref={(node) => {
          element = node;
          props.ref(asWebviewElement(
            node,
            handle,
          ));
        }}
      />
    );
  };
}

function asWebviewElement(
  node: HTMLElement,
  handle: SurfaceHandle,
): HTMLElement {
  const webview = node as WebviewElement;
  // Nothing is reported back: the renderer does not wait for either.
  webview.executeJavaScript = async (code): Promise<unknown> => {
    handle.execute(code);
    return undefined;
  };
  webview.insertCSS = async (css): Promise<string> => {
    handle.insertCSS(css);
    return '';
  };
  webview.reloadIgnoringCache = handle.reload;
  webview.reload = handle.reload;
  webview.openDevTools = (): void => {};
  webview.isLoading = (): boolean => false;
  return node;
}

function toDomEvent(event: SurfaceEvent): Event {
  if (event.event !== 'did-fail-load') {
    return new Event(event.event);
  }
  return Object.assign(
    new Event(event.event),
    failLoadDetails(event.errorDescription),
    { isMainFrame: event.isMainFrame },
  );
}
