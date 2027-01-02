import 'solid-js';
import type { RendererConfig } from '@/config';
import type { NativePort } from '@/renderer/host/android/protocol';

declare module 'solid-js' {
  namespace JSX {
    // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
    interface IntrinsicElements {
      webview: JSX.HTMLAttributes<HTMLElement> & {
        src?: string | undefined;
        partition?: string | undefined;
        preload?: string | undefined;
        useragent?: string | undefined;
        httpreferrer?: string | undefined;
        allowpopups?: boolean | undefined;
        nodeintegration?: boolean | undefined;
        disablewebsecurity?: boolean | undefined;
        plugins?: boolean | undefined;
        webpreferences?: string | undefined;
      };
    }
  }
}

declare global {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- declaration merging requires interface
  interface Window {
    catode: { config: RendererConfig | null };
    /** Only inside the Android app. */
    catodeAndroid?: NativePort;
  }
}
