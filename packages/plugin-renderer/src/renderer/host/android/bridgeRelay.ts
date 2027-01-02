import type { SendToBridge } from '@/renderer/host/types';
import { isTargetedRenderer } from '@/rendererTarget';
import type { WSMessage } from '@catode/catode/wire';
import type { PostToNative } from './protocol';

export type BridgeRelay = {
  onBridgeMessage(message: WSMessage, send: SendToBridge): void;
  onCaptured(png: string): void;
};

type RelayOptions = {
  rendererName: string;
  post: PostToNative;
};

/** Passes on to the app what the gateway asks of the renderer as a program, not as a page. */
export function createBridgeRelay({
  rendererName,
  post,
}: RelayOptions): BridgeRelay {
  let sentFingerprints: string | null = null;
  let answerCapture: SendToBridge | null = null;

  return {
    onBridgeMessage(
      message,
      send,
    ) {
      if (message.type === 'screenshot:capture') {
        answerCapture = send;
        post({ type: 'capture' });
        return;
      }
      if (message.type === 'restart') {
        if (isTargetedRenderer(
          message.payload,
          rendererName,
        )) {
          post({ type: 'restart' });
        }
        return;
      }
      if (message.type === 'state_sync') {
        const fingerprints = fingerprintsOf(message.payload.certs);
        const next = JSON.stringify(fingerprints);
        if (next !== sentFingerprints) {
          sentFingerprints = next;
          post({
            type: 'trusted-certs',
            fingerprints,
          });
        }
      }
    },
    onCaptured(png) {
      // On the connection the request came in on; if that one is gone, the gateway asks again.
      answerCapture?.({
        type: 'screenshot',
        payload: {
          renderer: rendererName,
          png,
        },
      });
      answerCapture = null;
    },
  };
}

function fingerprintsOf(certs: Record<string, { fingerprint: string }> | undefined): string[] {
  if (certs === undefined) {
    return [];
  }
  return Object.values(certs).map((cert) => cert.fingerprint)
    .sort();
}
