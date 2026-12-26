/**
 * A process that is done must end: a handle some plugin left open would keep it
 * alive, and a service manager or a CI job would go on waiting for it.
 * The timer is unreferenced, so it only ever fires in that case.
 */
export function exitAfter(
  deadlineMs: number,
  onStuck: () => void,
): void {
  setTimeout(
    () => {
      onStuck();
      process.exit();
    },
    deadlineMs,
  ).unref();
}
