import { createSignal } from 'solid-js';

const AFTER_FIRST_STATE_MS = 10_000;

// Shown from the start: a renderer that never reaches its gateway keeps saying which gateway it looks for.
const [
  splashVisible,
  setSplashVisible,
] = createSignal(true);

let hideTimer: ReturnType<typeof setTimeout> | undefined;
let hadState = false;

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
