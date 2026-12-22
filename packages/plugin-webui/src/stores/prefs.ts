import { createRoot } from 'solid-js';
import { createLocalStorageStore } from '@/lib/createLocalStorageStore';

const PREFS_KEY = 'catode.prefs';

export type Prefs = {
  sidebarCollapsed: boolean;
};

const DEFAULTS: Prefs = {
  sidebarCollapsed: false,
};

const [
  prefs,
  setPrefs,
] = createRoot(() => createLocalStorageStore<Prefs>(
  PREFS_KEY,
  DEFAULTS,
));

export {
  prefs,
  setPrefs,
};

export function usePrefs() {
  return {
    prefs,
    setPrefs,
  };
}
