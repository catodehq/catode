import type { JSX } from 'solid-js';
import { EmptyState } from '@/components/detailView';
import { useResource } from '@/routes/resource/ResourceLayout';

export function ResourceIndex(): JSX.Element {
  const resource = useResource();
  return (
    <EmptyState>
      {resource().create === undefined
        ? `Select a ${resource().page.noun}.`
        : `Select a ${resource().page.noun}, or create a new one.`}
    </EmptyState>
  );
}
