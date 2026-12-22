import type { CommandEnvelope } from '@/api/types';

export function commandSummary(command: CommandEnvelope): string {
  const [name] = Object.keys(command);
  if (name === undefined) {
    return '(empty)';
  }
  const args = command[name];
  const argText = typeof args === 'object' && args !== null
    ? Object.entries(args as Record<string, unknown>).map(([
        key,
        value,
      ]) => `${key}=${typeof value === 'string' ? value : JSON.stringify(value)}`).join(' ')
    : '';
  return argText === '' ? name : `${name} ${argText}`;
}
