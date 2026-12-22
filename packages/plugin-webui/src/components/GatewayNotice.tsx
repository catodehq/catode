import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { gatewayOutOfReach } from '@/api/runtimeConfig';
import { Mono } from '@/components/ui/text';
import { twc } from '@/styles/twc';

const Notice = twc(
  'div',
  `
    flex
    flex-col
    gap-1
    border
    border-ctp-red/40
    bg-ctp-red/15
    px-6
    py-3
    text-sm
  `,
  {
    variants: {
      isBoxed: {
        true: `
          rounded-lg
          px-4
        `,
      },
    },
  },
);

const Heading = twc(
  'strong',
  `
    font-semibold
    text-ctp-red
  `,
);

export function GatewayNotice(props: { isBoxed?: boolean }): JSX.Element {
  return (
    <Show when={gatewayOutOfReach()}>
      <Notice isBoxed={props.isBoxed ?? false}>
        <Heading>The gateway only accepts connections from its own machine.</Heading>
        <span>
          This page was loaded from
          {' '}
          <Mono>{window.location.hostname}</Mono>
          , and the gateway there listens on loopback only. Set
          {' '}
          <Mono>rest-api.host</Mono>
          {' '}
          to
          {' '}
          <Mono>0.0.0.0</Mono>
          {' '}
          and
          {' '}
          <Mono>auth.enabled</Mono>
          {' '}
          to
          {' '}
          <Mono>true</Mono>
          {' '}
          in its catode config, run
          {' '}
          <Mono>catode gateway restart</Mono>
          {' '}
          and
          {' '}
          <Mono>catode webui restart</Mono>
          , then reload. If the gateway is reachable at another address, enter it as the Gateway URL on the login
          screen.
        </span>
      </Notice>
    </Show>
  );
}
