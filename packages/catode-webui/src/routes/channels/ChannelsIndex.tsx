import type { JSX } from 'solid-js';
import { EmptyState } from '@/components/detailView';

export function ChannelsIndex(): JSX.Element {
  return <EmptyState>Select a channel, or create a new one.</EmptyState>;
}
