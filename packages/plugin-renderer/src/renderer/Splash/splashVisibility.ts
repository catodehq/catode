import { createSignal } from 'solid-js';
import { rendererConfig } from '@/renderer/env';

const AFTER_FIRST_STATE_MS = 10_000;

const atStart = rendererConfig?.splash !== false;

// Shown from the start: a renderer that never reaches its gateway keeps saying which gateway it looks for.
const [
  splashVisible,
  setSplashVisible,
] = createSignal(atStart);

let hideTimer: ReturnType<typeof setTimeout> | undefined;
let hadState = !atStart;

export { splashVisible };

export function showSplashFor(durationMs: number): void {
  clearTimeout(hideTimer);
  setSplashVisible(true);
  hideTimer = setTimeout(
    () => setSplashVisible(false),
    durationMs,
  );
}

export function hideSplashAfterFirstState(): void {
  if (hadState) {
    return;
  }
  hadState = true;
  showSplashFor(AFTER_FIRST_STATE_MS);
}
