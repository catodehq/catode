export function formatUptime(totalSeconds: number): string {
  const seconds = Math.floor(totalSeconds);
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (days > 0) {
    return `${days.toString()}d ${hours.toString()}h`;
  }
  if (hours > 0) {
    return `${hours.toString()}h ${minutes.toString()}m`;
  }
  return `${minutes.toString()}m ${(seconds % 60).toString()}s`;
}

export function formatBytes(bytes: number): string {
  const units = [
    'B',
    'KB',
    'MB',
    'GB',
    'TB',
  ];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit] ?? ''}`;
}

export function formatRelative(
  iso: string,
  now = Date.now(),
): string {
  const delta = Math.max(
    0,
    now - new Date(iso).getTime(),
  );
  const seconds = Math.floor(delta / 1000);
  if (seconds < 60) {
    return `${seconds.toString()}s ago`;
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes.toString()}m ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    return `${hours.toString()}h ago`;
  }
  return `${Math.floor(hours / 24).toString()}d ago`;
}

/** A value as one line of text: a string as it is, anything else as JSON. */
export const valueText = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value) ?? '');

export function countOf(
  count: number,
  noun: string,
): string {
  return `${count.toString()} ${count === 1 ? noun : `${noun}s`}`;
}

export function formatDuration(ms: number): string {
  if (ms < 1_000) {
    return `${Math.round(ms).toString()} ms`;
  }
  if (ms < 60_000) {
    return `${(ms / 1_000).toFixed(1)} s`;
  }
  return formatUptime(ms / 1_000);
}
