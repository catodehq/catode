import {
  app,
  BrowserWindow,
} from 'electron';
import WebSocket from 'ws';
import type {
  WSClientMessage,
  WSMessage,
} from '@catode/catode/wire';
import { withBridgeAuthToken } from './bridgeUrl';
import type { RendererConfig } from './config';
import { isTargetedRenderer } from './rendererTarget';

const WS_OPEN = 1; // WebSocket.OPEN

export type MainBridgeHandle = {
  stop: () => void;
  isCertTrusted: (fingerprint: string) => boolean;
};

export function connectMainBridge(config: RendererConfig): MainBridgeHandle {
  let stopped = false;
  let socket: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  const trusted = new Set<string>();

  const open = (): void => {
    if (stopped) {
      return;
    }
    const next = new WebSocket(withBridgeAuthToken(
      config.bridgeUrl,
      config.token,
    ));
    socket = next;

    next.on(
      'message',
      (raw: Buffer) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw.toString('utf8'));
        } catch {
          return;
        }
        if (!isMessage(parsed)) {
          return;
        }
        if (parsed.type === 'screenshot:capture') {
          void handleCapture(
            config,
            next,
          );
          return;
        }
        if (parsed.type === 'state_sync') {
          updateTrustedCerts(
            trusted,
            parsed.payload.certs,
          );
          return;
        }
        if (parsed.type === 'restart' && isTargetedRenderer(
          parsed.payload,
          config.rendererName,
        )) {
          console.log('catode-renderer: restart requested; exiting');
          app.quit();
        }
      },
    );

    next.on(
      'close',
      () => {
        if (socket === next) {
          socket = null;
        }
        if (stopped) {
          return;
        }
        reconnectTimer = setTimeout(
          () => {
            reconnectTimer = null;
            open();
          },
          config.reconnectMs,
        );
      },
    );

    next.on(
      'error',
      () => {
        // 'close' fires after 'error'; reconnect is handled there.
      },
    );
  };

  open();

  return {
    stop: (): void => {
      stopped = true;
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (socket !== null) {
        socket.close();
      }
    },
    isCertTrusted: (fingerprint) => trusted.has(fingerprint),
  };
}

export function updateTrustedCerts(
  set: Set<string>,
  certs: Record<string, { fingerprint: string }> | undefined,
): void {
  set.clear();
  if (certs === undefined) {
    return;
  }
  for (const cert of Object.values(certs)) {
    set.add(cert.fingerprint);
  }
}

async function handleCapture(
  config: RendererConfig,
  socket: WebSocket,
): Promise<void> {
  const png = await captureWindow().catch((error: unknown) => {
    console.error(
      'catode-renderer: capture failed',
      error,
    );
    return null;
  });
  if (png === null) {
    return;
  }
  sendIfOpen(
    socket,
    {
      type: 'screenshot',
      payload: {
        renderer: config.rendererName,
        png: png.toString('base64'),
      },
    },
  );
}

// The window's own pixels, channels included. Reading the desktop instead is not possible on Wayland
// without a portal prompt on the display.
async function captureWindow(): Promise<Buffer | null> {
  const window = BrowserWindow.getAllWindows()[0];
  if (window === undefined) {
    console.error('catode-renderer: capture requested before the window exists');
    return null;
  }
  const image = await window.webContents.capturePage();
  if (image.isEmpty()) {
    console.error('catode-renderer: the window returned an empty capture');
    return null;
  }
  return image.toPNG();
}

function sendIfOpen(
  socket: WebSocket,
  message: WSClientMessage,
): void {
  if (socket.readyState !== WS_OPEN) {
    return;
  }
  socket.send(JSON.stringify(message));
}

function isMessage(value: unknown): value is WSMessage {
  return (
    typeof value === 'object'
    && value !== null
    && typeof (value as Record<string, unknown>).type === 'string'
  );
}
