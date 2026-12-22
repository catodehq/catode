import type { JSX } from 'solid-js';
import { EmptyState } from '@/components/detailView';

export function OutputsIndex(): JSX.Element {
  return <EmptyState>Select an output, or display a channel on a new one.</EmptyState>;
}
