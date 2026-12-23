import type { JSX } from 'solid-js';
import { settings } from '@/api/resources';
import {
  ListItem,
  ListItemDescription,
  ListItemTitle,
  ResourceListLayout,
} from '@/components/listEditor';
import { countOf } from '@/lib/format';
import { settingsContext } from '@/routes/settings/context';

export function SettingsLayout(props: { children?: JSX.Element }): JSX.Element {
  return (
    <ResourceListLayout
      context={settingsContext}
      fetch={settings.list}
      slices={['settings']}
      label="plugins"
      basePath="/settings"
      matches={(
        plugin,
        term,
      ) => plugin.name.toLowerCase().includes(term)}
      item={(plugin) => (
        <ListItem
          msIcon="tune"
          href={`/settings/${encodeURIComponent(plugin.name)}`}
        >
          <ListItemTitle>{plugin.name}</ListItemTitle>
          <ListItemDescription>
            {`${countOf(
              Object.keys(plugin.values).length,
              'value',
            )} set`}
          </ListItemDescription>
        </ListItem>
      )}
    >
      {props.children}
    </ResourceListLayout>
  );
}
