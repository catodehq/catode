import type { Host } from '@/renderer/host/types';
import { createAndroidSurface } from './AndroidSurface';
import { createBridgeRelay } from './bridgeRelay';
import type {
  FromNative,
  NativePort,
  PostToNative,
} from './protocol';
import { createSurfaces } from './surfaces';

/**
 * Inside the Android app: a script of the app has set `window.catode` before the page's own ran, and
 * `port` is what the app added as `window.catodeAndroid`.
 */
export function createAndroidHost(port: NativePort): Host {
  const config = window.catode.config;
  const post: PostToNative = (message) => port.postMessage(JSON.stringify(message));
  const surfaces = createSurfaces(post);
  const relay = createBridgeRelay({
    rendererName: config?.rendererName ?? '',
    post,
  });

  port.onmessage = (event): void => {
    const message = parse(event.data);
    if (message === null) {
      return;
    }
    if (message.type === 'surface:event') {
      surfaces.dispatch(message);
    } else if (message.type === 'captured') {
      relay.onCaptured(message.png);
    }
  };

  return {
    kind: 'android',
    config,
    channelsBelowPage: true,
    ChannelSurface: createAndroidSurface(surfaces),
    onBridgeMessage: relay.onBridgeMessage,
  };
}

function parse(data: string): FromNative | null {
  try {
    const parsed: unknown = JSON.parse(data);
    if (typeof parsed === 'object' && parsed !== null && 'type' in parsed) {
      return parsed as FromNative;
    }
  } catch {
    // Not from the app's own code: dropped.
  }
  return null;
}
