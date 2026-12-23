import {
  createEffect,
  createRoot,
  createSignal,
  on,
} from 'solid-js';
import { apiBaseUrl } from '@/api/client';
import {
  apiUrl,
  token,
} from '@/stores/session';

const RECONNECT_MS = 2_000;

// `null` means "anything may have changed": sent whenever the stream (re)connects.
export type ChangeListener = (slice: string | null) => void;

const listeners = new Set<ChangeListener>();
let connection: AbortController | null = null;

// True from a dropped or refused connection until the next one opens.
const [
  changeStreamLost,
  setLost,
] = createSignal(false);

export { changeStreamLost };

function notify(slice: string | null): void {
  for (const listener of listeners) {
    listener(slice);
  }
}

function handleEvent(event: string): void {
  for (const line of event.split('\n')) {
    if (line.startsWith('data:')) {
      const { slice } = JSON.parse(line.slice(5)) as { slice: string };
      notify(slice);
    }
  }
}

// fetch rather than EventSource: EventSource cannot send an Authorization header.
async function readStream(signal: AbortSignal): Promise<void> {
  const headers: Record<string, string> = {};
  const current = token();
  if (current !== null) {
    headers.Authorization = `Bearer ${current}`;
  }
  const response = await fetch(
    `${apiBaseUrl()}/changes`,
    {
      headers,
      credentials: 'omit',
      signal,
    },
  );
  if (!response.ok || response.body === null) {
    return;
  }
  setLost(false);
  notify(null);

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const {
      done,
      value,
    } = await reader.read();
    if (done) {
      return;
    }
    const events = (buffer + value).split('\n\n');
    buffer = events.pop() ?? '';
    events.forEach(handleEvent);
  }
}

async function run(signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    await readStream(signal).catch(() => undefined);
    setLost(!signal.aborted);
    await new Promise((resolve) => {
      setTimeout(
        resolve,
        RECONNECT_MS,
      );
    });
  }
}

function open(): void {
  connection = new AbortController();
  void run(connection.signal);
}

function close(): void {
  connection?.abort();
  connection = null;
}

// Open only while someone listens and the page is visible. A hidden page,
// including one kept in the back/forward cache, would otherwise hold one of the
// six connections the browser allows to the gateway.
function sync(): void {
  if (listeners.size === 0 || document.visibilityState !== 'visible') {
    close();
  } else if (connection === null) {
    open();
  }
}

// The stream is read with the credentials it was opened with. New ones need a new
// connection, and connecting makes every view read again as whoever is signed in now.
createRoot(() => createEffect(on(
  () => [
    token(),
    apiUrl(),
  ],
  () => {
    if (connection !== null) {
      close();
      open();
    }
  },
  { defer: true },
)));

document.addEventListener(
  'visibilitychange',
  sync,
);
window.addEventListener(
  'pagehide',
  close,
);
window.addEventListener(
  'pageshow',
  sync,
);

export function subscribeToChanges(listener: ChangeListener): () => void {
  listeners.add(listener);
  sync();
  return () => {
    listeners.delete(listener);
    sync();
  };
}
