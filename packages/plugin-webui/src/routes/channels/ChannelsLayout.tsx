import type { JSX } from 'solid-js';
import { channels } from '@/api/resources';
import {
  ListItem,
  ListItemDescriptionLine,
  ListItemSub,
  ListItemTitle,
  ResourceListLayout,
} from '@/components/listEditor';
import {
  channelGroup,
  shortChannelName,
} from '@/lib/channels';
import { channelsContext } from '@/routes/channels/context';

export function ChannelsLayout(props: { children?: JSX.Element }): JSX.Element {
  return (
    <ResourceListLayout
      context={channelsContext}
      fetch={channels.list}
      slices={['channels']}
      label="channels"
      basePath="/channels"
      newHref="/channels/new"
      matches={(
        channel,
        term,
      ) => channel.name.toLowerCase().includes(term)
        || (channel.description?.toLowerCase().includes(term) ?? false)
        || channel.url.toLowerCase().includes(term)}
      groupOf={channelGroup}
      item={(channel) => (
        <ListItem
          msIcon="live_tv"
          href={`/channels/${encodeURIComponent(channel.name)}`}
        >
          <ListItemTitle>{shortChannelName(channel.name)}</ListItemTitle>
          <ListItemDescriptionLine text={channel.description} />
          <ListItemSub>{channel.url}</ListItemSub>
        </ListItem>
      )}
    >
      {props.children}
    </ResourceListLayout>
  );
}
