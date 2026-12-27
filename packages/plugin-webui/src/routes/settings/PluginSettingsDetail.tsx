import { useParams } from '@solidjs/router';
import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { settings } from '@/api/resources';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
  EmptyState,
} from '@/components/detailView';
import { SchemaForm } from '@/components/schemaForm/SchemaForm';
import { Muted } from '@/components/ui/text';
import { asSchema } from '@/lib/jsonSchema';
import { useSettings } from '@/routes/settings/context';

// `settings:set` merges top-level keys; a key dropped in the form is sent as
// `null`, the delete sentinel, so the saved record matches what's on screen.
function toPatch(
  current: Record<string, unknown>,
  next: Record<string, unknown>,
): Record<string, unknown> {
  const patch: Record<string, unknown> = { ...next };
  for (const key of Object.keys(current)) {
    if (!(key in next)) {
      patch[key] = null;
    }
  }
  return patch;
}

export function PluginSettingsDetail(): JSX.Element {
  const params = useParams();
  const { list } = useSettings();

  const plugin = () => list()?.find((entry) => entry.name === params.plugin);

  return (
    <Show
      when={!list.loading}
      fallback={<EmptyState>Loading…</EmptyState>}
    >
      <Show
        when={plugin()}
        fallback={<EmptyState>No settings registered under that plugin name.</EmptyState>}
        keyed
      >
        {(current) => (
          <>
            <DetailHeader>
              <DetailTitle>{current.name}</DetailTitle>
            </DetailHeader>
            <DetailBody>
              <Show when={Object.keys(asSchema(current.schema).properties ?? {}).length === 0}>
                <Muted>This plugin declares no settings fields.</Muted>
              </Show>
              <SchemaForm
                schema={asSchema(current.schema)}
                value={current.values}
                submitLabel="Save"
                onSubmit={async (next) => {
                  await settings.patch(
                    current.name,
                    toPatch(
                      current.values,
                      next,
                    ),
                  );
                }}
              />
            </DetailBody>
          </>
        )}
      </Show>
    </Show>
  );
}
