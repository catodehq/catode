import type { Channel } from '@/api/types';
import type { ComboboxOption } from '@/lib/filterOptions';

const MANAGED_PROVIDER = 'managed-channels';

export const isManaged = (channel: Channel): boolean => channel.provider === MANAGED_PROVIDER;

/** The plugin that provides the channel, unless it is a managed one. */
export const channelGroup = (channel: Channel): string | undefined => (isManaged(channel) ? undefined : channel.provider);

/** `acme:menu` without the `acme:`, for where the provider is shown separately. */
export const shortChannelName = (name: string): string => name.slice(name.indexOf(':') + 1);

export const providerOf = (name: string): string | undefined => (name.includes(':')
  ? name.slice(
      0,
      name.indexOf(':'),
    )
  : undefined);

/** `current` stays selectable while its provider is not providing it. */
export function channelOptions(
  channels: readonly Channel[],
  current?: string,
): ComboboxOption[] {
  const options = channels.map((channel): ComboboxOption => ({
    value: channel.name,
    label: shortChannelName(channel.name),
    note: channel.url,
    group: channelGroup(channel),
  }));
  return current === undefined || current === '' || channels.some((channel) => channel.name === current)
    ? options
    : [
        {
          value: current,
          label: `${current} (not available)`,
        },
        ...options,
      ];
}
