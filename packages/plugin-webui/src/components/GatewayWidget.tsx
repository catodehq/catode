import {
  useLocation,
  useNavigate,
} from '@solidjs/router';
import {
  createEffect,
  createSignal,
  on,
  onCleanup,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { changeStreamLost } from '@/api/changeStream';
import { gatewayUrl } from '@/api/client';
import type {
  AccessInfo,
  DeviceInfo,
} from '@/api/types';
import { Badge } from '@/components/ui/Badge';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { formatUptime } from '@/lib/format';
import { useSession } from '@/stores/session';
import { twc } from '@/styles/twc';

export type GatewayReading = DeviceInfo & { readAt: number };

const Anchor = twc(
  'div',
  `
    md:relative
    flex
    min-w-0
  `,
);

const Chip = twc(
  'button',
  `
    flex
    h-9
    min-w-0
    cursor-pointer
    items-center
    gap-2
    rounded-lg
    pr-1.5
    pl-3
    text-sm
    font-semibold
    hover:bg-raised-hover
  `,
  {
    variants: {
      isOpen: {
        false: `
          bg-raised
        `,
        true: `
          bg-raised-hover
        `,
      },
      tone: {
        ok: `
          text-fg
        `,
        warn: `
          text-warn
        `,
      },
    },
  },
);

const ChipName = twc(
  'span',
  `
    truncate
  `,
);

const ChipChevron = twc(
  'span',
  `
    flex
    shrink-0
    text-fg-muted
  `,
);

const Dot = twc(
  'span',
  `
    size-1.5
    shrink-0
    rounded-full
  `,
  {
    variants: {
      tone: {
        ok: `
          bg-ok
        `,
        warn: `
          bg-warn
        `,
      },
    },
  },
);

const Panel = twc(
  'section',
  `
    fixed
    top-[62px]
    right-3
    left-3
    z-30
    flex
    flex-col
    gap-3.5
    rounded-xl
    bg-raised
    p-4
    shadow-2xl
    md:absolute
    md:top-full
    md:right-0
    md:left-auto
    md:mt-2
    md:w-[340px]
  `,
);

const Group = twc(
  'div',
  `
    flex
    flex-col
    gap-1.5
  `,
);

const Heading = twc(
  'div',
  `
    flex
    items-center
    gap-2.5
  `,
);

const Name = twc(
  'span',
  `
    min-w-0
    flex-1
    truncate
    text-base
    font-semibold
  `,
);

const Status = twc(
  'span',
  `
    flex
    shrink-0
    items-center
    gap-1.5
    text-xs
    font-medium
  `,
  {
    variants: {
      tone: {
        ok: `
          text-ok
        `,
        warn: `
          text-warn
        `,
      },
    },
  },
);

const Detail = twc(
  'span',
  `
    text-xs
    leading-relaxed
    text-fg-muted
  `,
);

const Address = twc(
  'span',
  `
    truncate
    font-mono
    text-xs
    text-fg-muted
  `,
);

const Divider = twc(
  'div',
  `
    h-px
    bg-fg/10
  `,
);

const Role = twc(
  'span',
  `
    text-base
    font-semibold
  `,
);

const Strong = twc(
  'span',
  `
    font-semibold
    text-fg
  `,
);

const PanelButton = twc(
  'button',
  `
    h-10
    cursor-pointer
    rounded-md
    bg-raised-hover
    text-sm
    font-semibold
    hover:bg-fg/15
  `,
);

const ROLE_LABEL = {
  admin: 'Admin',
  operator: 'Operator',
  viewer: 'Viewer',
} as const;

const ROLE_LIMIT = {
  admin: '',
  operator: ' Settings and access need an admin.',
  viewer: ' This role can look, not change anything.',
} as const;

const roleOf = (access: AccessInfo): keyof typeof ROLE_LABEL | undefined => ('role' in access ? access.role : undefined);

function AccessSummary(props: { access: AccessInfo }): JSX.Element {
  const role = () => roleOf(props.access);
  return (
    <Group>
      <Detail>Your access</Detail>
      <Heading>
        <Role>
          <Show
            when={role()}
            fallback={props.access.via === 'open' ? 'Full access' : 'None'}
          >
            {(known) => ROLE_LABEL[known()]}
          </Show>
        </Role>
        <Show when={props.access.via === 'open'}>
          <Badge tone="accent">auth off</Badge>
        </Show>
        <Show when={props.access.via === 'network'}>
          <Badge tone="on">trusted network</Badge>
        </Show>
        <Show when={props.access.via === 'token'}>
          <Badge tone="on">token</Badge>
        </Show>
      </Heading>
      <Detail>
        <Show when={props.access.via === 'open'}>
          Authentication is off. Anyone who can reach this gateway can change it.
        </Show>
        <Show when={props.access.via === 'network'}>
          This browser is on a network the gateway trusts. No token needed.
        </Show>
        <Show when={props.access.via === 'token'}>
          Signed in with the token
          {' '}
          <Strong>{'client' in props.access ? props.access.client : ''}</Strong>
          .
        </Show>
        <Show when={role()}>
          {(known) => ROLE_LIMIT[known()]}
        </Show>
      </Detail>
    </Group>
  );
}

const clock = (date: Date): string => date.toLocaleTimeString(
  [],
  {
    hour: '2-digit',
    minute: '2-digit',
  },
);

export function GatewayWidget(props: { gateway: GatewayReading | undefined }): JSX.Element {
  const session = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  let anchor: HTMLDivElement | undefined;

  const [
    openedAt,
    setOpenedAt,
  ] = createSignal<number>();
  const [
    lostAt,
    setLostAt,
  ] = createSignal<Date>();

  const isOpen = () => openedAt() !== undefined;
  const close = () => setOpenedAt(undefined);
  const toggle = () => setOpenedAt(isOpen() ? undefined : Date.now());

  createEffect(on(
    changeStreamLost,
    (lost) => setLostAt(lost ? new Date() : undefined),
  ));
  createEffect(on(
    () => location.pathname,
    close,
    { defer: true },
  ));

  const closeOnOutside = (event: PointerEvent) => {
    if (anchor !== undefined && !anchor.contains(event.target as Node)) {
      close();
    }
  };
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      close();
    }
  };
  document.addEventListener(
    'pointerdown',
    closeOnOutside,
  );
  document.addEventListener(
    'keydown',
    closeOnEscape,
  );
  onCleanup(() => {
    document.removeEventListener(
      'pointerdown',
      closeOnOutside,
    );
    document.removeEventListener(
      'keydown',
      closeOnEscape,
    );
  });

  const tone = () => (changeStreamLost() ? 'warn' : 'ok');
  const uptimeNow = (gateway: GatewayReading) => gateway.uptime + ((openedAt() ?? gateway.readAt) - gateway.readAt) / 1_000;

  return (
    <Anchor ref={anchor}>
      <Chip
        type="button"
        isOpen={isOpen()}
        tone={tone()}
        aria-expanded={isOpen()}
        aria-haspopup="dialog"
        title="Gateway and access"
        onClick={toggle}
      >
        <Dot tone={tone()} />
        <ChipName>{props.gateway?.name ?? 'Not connected'}</ChipName>
        <ChipChevron>
          <MaterialSymbol
            size={16}
            symbol="expand_more"
          />
        </ChipChevron>
      </Chip>
      <Show when={isOpen()}>
        <Panel
          role="dialog"
          aria-label="Gateway and access"
        >
          <Group>
            <Heading>
              <Name>{props.gateway?.name ?? 'Not connected'}</Name>
              <Status tone={tone()}>
                <Dot tone={tone()} />
                {changeStreamLost() ? 'Reconnecting…' : 'Live'}
              </Status>
            </Heading>
            <Show
              when={lostAt()}
              fallback={(
                <Show when={props.gateway}>
                  {(gateway) => (
                    <Detail>
                      {[
                        gateway().hostname,
                        `catode ${gateway().version}`,
                        `up ${formatUptime(uptimeNow(gateway()))}`,
                      ].join(' · ')}
                    </Detail>
                  )}
                </Show>
              )}
            >
              {(since) => (
                <Detail>
                  {`Live updates lost at ${clock(since())}. What you see may be out of date.`}
                </Detail>
              )}
            </Show>
            <Address>{gatewayUrl()}</Address>
          </Group>
          <Show when={props.gateway}>
            {(gateway) => (
              <>
                <Divider />
                <AccessSummary access={gateway().access} />
              </>
            )}
          </Show>
          <Show
            when={session.token() !== null}
            fallback={(
              <Show when={props.gateway?.access.via !== 'open'}>
                <PanelButton
                  type="button"
                  onClick={() => navigate('/login')}
                >
                  Sign in with a token
                </PanelButton>
              </Show>
            )}
          >
            <PanelButton
              type="button"
              onClick={() => {
                close();
                session.clearToken();
              }}
            >
              Sign out
            </PanelButton>
          </Show>
        </Panel>
      </Show>
    </Anchor>
  );
}
