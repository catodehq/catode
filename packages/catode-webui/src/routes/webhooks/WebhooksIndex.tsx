import type { JSX } from 'solid-js';
import { EmptyState } from '@/components/detailView';

export function WebhooksIndex(): JSX.Element {
  return <EmptyState>Select a webhook, or create a new one.</EmptyState>;
}
