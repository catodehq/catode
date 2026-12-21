import {
  BrowserWindow,
  desktopCapturer,
  screen,
} from 'electron';
import WebSocket from 'ws';
import type {
  WSClientMessage,
  WSMessage,
} from '@catode/catode/wire';
import { withBridgeAuthToken } from './bridgeUrl';
import type { RendererConfig } from './config';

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
  try {
    const png = await capturePrimaryDisplay();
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
  } catch (error) {
    console.error(
      'catode-renderer: desktop capture failed',
      error,
    );
  }
}

async function capturePrimaryDisplay(): Promise<Buffer> {
  // Falls back to {x:0,y:0} if no window is open yet, which resolves to the primary display.
  const win = BrowserWindow.getAllWindows()[0];
  const bounds = win?.getBounds() ?? {
    x: 0,
    y: 0,
  };
  const display = screen.getDisplayNearestPoint({
    x: bounds.x,
    y: bounds.y,
  });
  const {
    width,
    height,
  } = display.size;
  const scale = display.scaleFactor;

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: {
      width: Math.round(width * scale),
      height: Math.round(height * scale),
    },
  });

  const source = sources.find((s) => Number(s.display_id) === display.id) ?? sources[0];
  if (source === undefined) {
    throw new Error('no screen sources available from desktopCapturer');
  }
  return source.thumbnail.toPNG();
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
