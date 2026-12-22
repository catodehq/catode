import type { JSX } from 'solid-js';
import { EmptyState } from '@/components/detailView';

export function ScreensIndex(): JSX.Element {
  return <EmptyState>Select a screen, or display a channel on a new one.</EmptyState>;
}
