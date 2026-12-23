import { A } from '@solidjs/router';
import type { JSX } from 'solid-js';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { twc } from '@/styles/twc';

export const Container = twc(
  A,
  `
    flex
    flex-row
    gap-4
    px-3
    py-3
    no-underline
    rounded-md
    transition-colors
    text-fg
    hover:bg-surface/60
    aria-[current=page]:bg-surface
  `,
);

const IconWrapper = twc(
  'div',
  `
    w-[36px]
    h-[36px]
    flex
    shrink-0
    justify-center
    items-center
    mt-1
    rounded-full
    bg-raised
    text-fg-muted
  `,
);

const Content = twc(
  'div',
  `
    flex
    flex-col
    flex-1
    min-w-0
  `,
);

type Props = {
  msIcon: string;
  href: string;
  children?: JSX.Element;
};

export function ListItem(props: Props) {
  return (
    <Container href={props.href}>
      <IconWrapper>
        <MaterialSymbol
          size={24}
          symbol={props.msIcon}
        />
      </IconWrapper>
      <Content>
        {props.children}
      </Content>
    </Container>
  );
}
