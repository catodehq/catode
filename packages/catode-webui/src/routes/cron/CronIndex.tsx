import type { JSX } from 'solid-js';
import { EmptyState } from '@/components/detailView';

export function CronIndex(): JSX.Element {
  return <EmptyState>Select a cron, or create a new one.</EmptyState>;
}
