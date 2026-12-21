import {
  createRoot,
  createSignal,
} from 'solid-js';
import { createLocalStorageStore } from '@/lib/createLocalStorageStore';

const SESSION_KEY = 'catode.session';

type SessionState = {
  token: string | null;
  apiUrl: string | null;
};

const [
  session,
  setSession,
] = createRoot(() => createLocalStorageStore<SessionState>(
  SESSION_KEY,
  {
    token: null,
    apiUrl: null,
  },
));

const [
  unauthorizedCount,
  setUnauthorizedCount,
] = createSignal(0);

export const token = (): string | null => session.token;
export const apiUrl = (): string | null => session.apiUrl;

export { unauthorizedCount };

export function setToken(value: string | null): void {
  setSession(
    'token',
    value,
  );
}

export function clearToken(): void {
  setToken(null);
}

export function setApiUrl(value: string | null): void {
  setSession(
    'apiUrl',
    value,
  );
}

export function signalUnauthorized(): void {
  clearToken();
  setUnauthorizedCount((n) => n + 1);
}

export function useSession() {
  return {
    token,
    apiUrl,
    setToken,
    clearToken,
    setApiUrl,
  };
}
