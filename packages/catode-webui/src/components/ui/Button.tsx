import { A } from '@solidjs/router';
import {
  Match,
  Switch,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { twc } from '@/styles/twc';
import { MaterialSymbol } from './MaterialSymbol';

const containerStyles = `
  relative
  inline-flex
  items-center
  justify-center
  gap-2
  rounded
  font-bold
  transition-colors
  cursor-pointer
  whitespace-nowrap
  disabled:opacity-50
  disabled:cursor-default
  disabled:pointer-events-none
`;

const containerVariants = {
  variants: {
    layout: {
      primary: `
        bg-ctp-sapphire-500
        hover:bg-ctp-sapphire-400
        active:bg-ctp-sapphire-300
        text-shark-900
      `,
      secondary: `
        bg-zinc-800
        hover:bg-zinc-700
        active:bg-zinc-600
        border
        border-zinc-700
        text-shark-100
      `,
      shark: `
        bg-shark-700
        hover:bg-shark-600
        active:bg-shark-500
        border
        border-shark-500
        text-cyan-400
        hover:text-cyan-500
      `,
      ghost: `
        hover:bg-zinc-700
        active:bg-zinc-600
        text-shark-200
      `,
      'ghost-success': `
        hover:bg-zinc-700
        active:bg-zinc-600
        text-emerald-400
      `,
      danger: `
        bg-ctp-red-800
        text-white
        hover:bg-ctp-red-700
        active:bg-ctp-red
      `,
      nav: `
        px-2
        text-ctp-text
        no-underline
        transition-colors
        hover:bg-ctp-blue/10
        aria-[current=page]:bg-ctp-blue/10
        aria-[current=page]:text-ctp-blue
        font-normal
      `,
      'nav-link': `
        w-full
        justify-start
        px-2
        text-ctp-text
        no-underline
        transition-colors
        hover:bg-ctp-blue/10
        aria-[current=page]:bg-ctp-blue/10
        aria-[current=page]:text-ctp-blue
        font-normal
      `,
      list: `
        justify-start
        text-shark-100
        hover:bg-zinc-700
        active:bg-zinc-600
        px-2
        font-normal
      `,
      'list-success': `
        justify-start
        text-emerald-400
        hover:bg-zinc-700
        active:bg-zinc-600
        px-2
        font-normal
      `,
    },
    size: {
      sm: `
        text-xs
        p-1
        leading-6
      `,
      md: `
        text-sm
        leading-6
        px-2
        py-1.5
      `,
      lg: `
        text-sm
        leading-10
        px-4
        py-2
      `,
      'lg-p0': `
        text-sm
        leading-10
        p-0
      `,
    },
  },
  defaultVariants: {
    layout: 'primary',
    size: 'md',
  },
} as const;

const ButtonContainer = twc(
  'button',
  containerStyles,
  containerVariants,
);

const LinkContainer = twc(
  A,
  containerStyles,
  containerVariants,
);

const Overlay = twc(
  'div',
  `
    absolute
    inset-0
    flex
    items-center
    justify-center
    rounded
  `,
  {
    variants: {
      status: {
        success: `
          bg-emerald-300
          text-emerald-800
        `,
        processing: `
          bg-sky-600
          text-shark-200
        `,
      },
    },
  },
);

const Spinner = twc(
  'span',
  `
    inline-flex
    items-center
    justify-center
    animate-spin
    leading-none
  `,
);

const Label = twc(
  'span',
  '',
  {
    variants: {
      isResponsive: {
        false: null,
        true: `
          hidden
          md:inline
        `,
      },
    },
  },
);

type Layout
  = | 'primary'
    | 'secondary'
    | 'shark'
    | 'ghost'
    | 'ghost-success'
    | 'danger'
    | 'nav'
    | 'nav-link'
    | 'list'
    | 'list-success';

type Size = 'sm' | 'md' | 'lg' | 'lg-p0';

type CommonProps = {
  layout: Layout;
  size?: Size;
  label?: string;
  content?: JSX.Element;
  title?: string;
  msIcon?: string;
  iconPosition?: 'left' | 'right';
  status?: 'success' | 'processing' | undefined;
  withHiddenLabel?: boolean;
  withResponsiveLabel?: boolean;
};

type Props
  = | (CommonProps & {
    renderAs: 'button';
    type?: 'submit' | 'reset' | 'button';
    isDisabled?: boolean;
    onClick?: () => void;
  })
  | (CommonProps & {
    renderAs: 'link';
    href: string;
    onClick?: () => void;
  });

export function Button(props: Props): JSX.Element {
  const body = (): JSX.Element => (
    <>
      {props.msIcon && props.iconPosition !== 'right' && (
        <MaterialSymbol
          size={24}
          symbol={props.msIcon}
        />
      )}
      {props.label && !props.withHiddenLabel && (
        <Label isResponsive={props.withResponsiveLabel}>{props.label}</Label>
      )}
      {props.content}
      {props.msIcon && props.iconPosition === 'right' && (
        <MaterialSymbol
          size={24}
          symbol={props.msIcon}
        />
      )}
      <Switch>
        <Match when={props.status === 'success'}>
          <Overlay status="success">
            <MaterialSymbol
              size={24}
              symbol="check"
            />
          </Overlay>
        </Match>
        <Match when={props.status === 'processing'}>
          <Overlay status="processing">
            <Spinner style={{ 'transform-origin': '50% 50%' }}>
              <MaterialSymbol
                size={24}
                symbol="progress_activity"
              />
            </Spinner>
          </Overlay>
        </Match>
      </Switch>
    </>
  );

  return props.renderAs === 'link'
    ? (
        <LinkContainer
          layout={props.layout}
          size={props.size}
          href={props.href}
          title={props.title}
          onClick={props.onClick}
        >
          {body()}
        </LinkContainer>
      )
    : (
        <ButtonContainer
          layout={props.layout}
          size={props.size}
          type={props.type}
          title={props.title}
          disabled={props.isDisabled}
          onClick={props.onClick}
        >
          {body()}
        </ButtonContainer>
      );
}
