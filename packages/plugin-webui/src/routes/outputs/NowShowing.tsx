import { A } from '@solidjs/router';
import {
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import type {
  Channel,
  OutputEntry,
} from '@/api/types';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import {
  SectionTitle,
  Stack,
} from '@/components/ui/flow';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { Muted } from '@/components/ui/text';
import {
  isManaged,
  providerOf,
  shortChannelName,
} from '@/lib/channels';
import { valueText } from '@/lib/format';
import { twc } from '@/styles/twc';

const ChannelRow = twc(
  'div',
  `
    flex
    items-center
    gap-3
  `,
);

const ChannelIcon = twc(
  'div',
  `
    flex
    shrink-0
    items-center
    justify-center
    w-10
    h-10
    rounded-full
    bg-raised
    text-fg-muted
  `,
);

const ChannelText = twc(
  'div',
  `
    flex
    flex-col
    min-w-0
  `,
);

const ChannelName = twc(
  'span',
  `
    font-semibold
    text-fg
  `,
);

const ChannelLink = twc(
  A,
  `
    font-semibold
    text-fg
    no-underline
    hover:text-accent
  `,
);

const ChannelUrl = twc(
  'span',
  `
    truncate
    font-mono
    text-xs
    text-fg-muted
  `,
);

const EnvCaption = twc(
  'div',
  `
    pb-1
    text-sm
    text-fg-muted
  `,
);

const EnvList = twc(
  'dl',
  `
    flex
    flex-col
    m-0
  `,
  {
    variants: {
      isNested: {
        true: `
          ml-1
          border-l
          border-line
          pl-3
        `,
        false: `
          divide-y
          divide-line
        `,
      },
    },
  },
);

const EnvRow = twc(
  'div',
  `
    grid
    items-center
    gap-x-3
  `,
  {
    variants: {
      isNested: {
        true: `
          py-0.5
        `,
        false: `
          min-h-9
          py-1.5
        `,
      },
    },
  },
);

const EnvKey = twc(
  'dt',
  `
    break-all
    font-mono
    text-xs
    text-fg-muted
  `,
);

const EnvValue = twc(
  'dd',
  `
    min-w-0
    m-0
    break-all
    font-mono
    text-sm
    text-fg
  `,
);

const EnvSource = twc(
  'dd',
  `
    col-start-3
    row-start-1
    m-0
  `,
);

const EnvChildren = twc(
  'dd',
  `
    col-span-full
    m-0
    pt-1
  `,
);

type Entry = [string, unknown];

type Props = {
  output: OutputEntry;
  channel: Channel | undefined;
  isLoading: boolean;
};

const KEY_COLUMN_REM = 6;
const INDENT_REM = 1;

// Each level is indented by one step and its key column is one step narrower, so values line up at every depth.
const columns = (depth: number): JSX.CSSProperties => ({
  'grid-template-columns': `${Math.max(
    KEY_COLUMN_REM - depth * INDENT_REM,
    2,
  )}rem minmax(0, 1fr) auto`,
});

const childEntries = (value: unknown): Entry[] => {
  if (Array.isArray(value)) {
    return value.map((item: unknown): Entry => [
      '-',
      item,
    ]);
  }
  return typeof value === 'object' && value !== null ? Object.entries(value) : [];
};

type EntriesProps = {
  entries: Entry[];
  depth: number;
  isOverridden?: (key: string) => boolean;
};

function EnvEntries(props: EntriesProps): JSX.Element {
  return (
    <EnvList isNested={props.depth > 0}>
      <For each={props.entries}>
        {([
          key,
          value,
        ]) => {
          const children = childEntries(value);
          return (
            <EnvRow
              isNested={props.depth > 0}
              style={columns(props.depth)}
            >
              <EnvKey>{key}</EnvKey>
              <EnvValue>{children.length > 0 ? '' : valueText(value)}</EnvValue>
              <Show when={props.isOverridden}>
                {(isOverridden) => (
                  <EnvSource>
                    <Badge tone={isOverridden()(key) ? 'on' : 'off'}>
                      {isOverridden()(key) ? 'override' : 'from channel'}
                    </Badge>
                  </EnvSource>
                )}
              </Show>
              <Show when={children.length > 0}>
                <EnvChildren>
                  <EnvEntries
                    entries={children}
                    depth={props.depth + 1}
                  />
                </EnvChildren>
              </Show>
            </EnvRow>
          );
        }}
      </For>
    </EnvList>
  );
}

export function NowShowing(props: Props): JSX.Element {
  const entries = (): Entry[] => Object.entries({
    ...props.channel?.env,
    ...props.output.env,
  });
  const isOverridden = (key: string): boolean => Object.hasOwn(
    props.output.env ?? {},
    key,
  );

  return (
    <Card>
      <Stack>
        <SectionTitle>Now showing</SectionTitle>
        <ChannelRow>
          <ChannelIcon>
            <MaterialSymbol
              size={24}
              symbol="live_tv"
            />
          </ChannelIcon>
          <ChannelText>
            <Show
              when={props.channel !== undefined && isManaged(props.channel)}
              fallback={<ChannelName>{shortChannelName(props.output.channel)}</ChannelName>}
            >
              <ChannelLink href={`/managed-channels/${encodeURIComponent(props.output.channel)}`}>
                {shortChannelName(props.output.channel)}
              </ChannelLink>
            </Show>
            <Show when={providerOf(props.output.channel)}>
              {(provider) => <Muted>{`from ${provider()}`}</Muted>}
            </Show>
            <Show
              when={props.channel}
              fallback={(
                <Show when={!props.isLoading}>
                  <Muted>Not available right now. The output idles until the channel is provided again.</Muted>
                </Show>
              )}
            >
              {(channel) => <ChannelUrl>{channel().url}</ChannelUrl>}
            </Show>
          </ChannelText>
        </ChannelRow>
        <Show
          when={entries().length > 0}
          fallback={<Muted>The page receives no env.</Muted>}
        >
          <div>
            <EnvCaption>Env the page receives</EnvCaption>
            <EnvEntries
              entries={entries()}
              depth={0}
              isOverridden={isOverridden}
            />
          </div>
        </Show>
      </Stack>
    </Card>
  );
}
