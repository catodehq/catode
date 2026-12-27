import type { CommandEnvelope } from '@/api/types';
import { valueText } from '@/lib/format';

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
      ]) => `${key}=${valueText(value)}`).join(' ')
    : '';
  return argText === '' ? name : `${name} ${argText}`;
}
