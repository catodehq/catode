import type { WSMessage } from '@catode/catode/wire';

export type BridgeOptions = {
  url: string;
  reconnectDelayMs: number;
  onMessage: (message: WSMessage) => void;
  onConnect: () => void;
  onDisconnect: () => void;
};

export function connectBridge(options: BridgeOptions): () => void {
  let stopped = false;
  let socket: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const open = (): void => {
    if (stopped) {
      return;
    }
    const next = new WebSocket(options.url);
    socket = next;

    next.addEventListener(
      'open',
      () => {
        options.onConnect();
      },
    );

    next.addEventListener(
      'message',
      (event) => {
        const data = event.data;
        if (typeof data !== 'string') {
          return;
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(data);
        } catch {
          return;
        }
        if (parsed === null || typeof parsed !== 'object' || !('type' in parsed)) {
          return;
        }
        options.onMessage(parsed as WSMessage);
      },
    );

    next.addEventListener(
      'close',
      () => {
        if (socket === next) {
          socket = null;
        }
        options.onDisconnect();
        if (stopped) {
          return;
        }
        reconnectTimer = setTimeout(
          () => {
            reconnectTimer = null;
            open();
          },
          options.reconnectDelayMs,
        );
      },
    );

    next.addEventListener(
      'error',
      () => {
      },
    );
  };

  open();

  return (): void => {
    stopped = true;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (socket !== null) {
      socket.close();
    }
  };
}
