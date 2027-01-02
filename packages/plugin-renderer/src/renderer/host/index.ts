import { createAndroidHost } from './android';
import { createBrowserHost } from './browser';
import { createElectronHost } from './electron';
import type { Host } from './types';

export type {
  ChannelSurfaceProps,
  Host,
  SendToBridge,
  WebviewElement,
} from './types';

export function selectHost(): Host {
  if (typeof window === 'undefined') {
    return createBrowserHost();
  }
  if (window.catodeAndroid !== undefined) {
    return createAndroidHost(window.catodeAndroid);
  }
  if ('catode' in window) {
    return createElectronHost();
  }
  return createBrowserHost();
}
