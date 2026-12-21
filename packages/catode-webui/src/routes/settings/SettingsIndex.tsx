import type { JSX } from 'solid-js';
import { EmptyState } from '@/components/detailView';

export function SettingsIndex(): JSX.Element {
  return <EmptyState>Select a plugin to edit its runtime settings.</EmptyState>;
}
