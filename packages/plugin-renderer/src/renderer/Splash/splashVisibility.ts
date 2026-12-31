import { createSignal } from 'solid-js';
import { setTimeoutAt } from '@/lib/setTimeoutAt';
import { rendererConfig } from '@/renderer/env';

const AFTER_FIRST_STATE_MS = 10_000;

const atStart = rendererConfig?.splash !== false;

// Shown from the start: a renderer that never reaches its gateway keeps saying which gateway it looks for.
const [
  splashVisible,
  setSplashVisible,
] = createSignal(atStart);

let cancelHide: (() => void) | undefined;
let hadState = !atStart;

export { splashVisible };

export function showSplashFor(durationMs: number): void {
  cancelHide?.();
  setSplashVisible(true);
  cancelHide = setTimeoutAt(
    Date.now() + durationMs,
    () => setSplashVisible(false),
  );
}

export function hideSplashAfterFirstState(): void {
  if (hadState) {
    return;
  }
  hadState = true;
  showSplashFor(AFTER_FIRST_STATE_MS);
}
