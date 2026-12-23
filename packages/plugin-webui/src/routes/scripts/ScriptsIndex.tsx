import type { JSX } from 'solid-js';
import { EmptyState } from '@/components/detailView';

export function ScriptsIndex(): JSX.Element {
  return <EmptyState>Select a script, or create a new one.</EmptyState>;
}
