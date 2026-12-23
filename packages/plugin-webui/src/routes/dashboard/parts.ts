import { twc } from '@/styles/twc';

export const Page = twc(
  'div',
  `
    flex
    flex-col
    gap-6
    max-w-[1600px]
  `,
);

export const Hero = twc(
  'div',
  `
    flex
    flex-wrap
    items-end
    justify-between
    gap-4
  `,
);

export const HeroName = twc(
  'h2',
  `
    m-0
    text-3xl
    font-bold
    tracking-tight
    text-fg
  `,
);

export const HeroSub = twc(
  'p',
  `
    m-0
    mt-1
    text-sm
    text-fg-muted
  `,
);

export const Pills = twc(
  'div',
  `
    flex
    flex-wrap
    items-center
    gap-2
  `,
);

export const Pill = twc(
  'span',
  `
    inline-flex
    items-center
    gap-1.5
    rounded-full
    bg-surface
    px-3
    py-1
    text-xs
    font-medium
    whitespace-nowrap
  `,
  {
    variants: {
      tone: {
        neutral: `
          text-fg
        `,
        ok: `
          text-ok
        `,
        warn: `
          text-warn
        `,
        bad: `
          text-danger
        `,
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export const Dot = twc(
  'span',
  `
    inline-block
    h-2
    w-2
    rounded-full
    bg-current
  `,
);

export const Grid = twc(
  'div',
  `
    grid
    grid-flow-dense
    grid-cols-1
    gap-5
    @2xl:grid-cols-2
    @4xl:grid-cols-3
  `,
);

export const Panel = twc(
  'section',
  `
    flex
    flex-col
    @container
    min-w-0
    rounded-xl
    bg-surface
  `,
  {
    variants: {
      span: {
        one: '',
        two: `
          @2xl:col-span-2
        `,
        three: `
          @2xl:col-span-2
          @4xl:col-span-3
        `,
      },
    },
    defaultVariants: { span: 'one' },
  },
);

export const PanelHeader = twc(
  'header',
  `
    flex
    items-center
    justify-between
    gap-3
    min-h-12
    px-5
    pt-3
  `,
);

export const PanelTitle = twc(
  'h3',
  `
    m-0
    flex
    items-center
    gap-2
    text-sm
    font-semibold
    text-fg
  `,
);

export const PanelActions = twc(
  'div',
  `
    flex
    items-center
    gap-2
  `,
);

export const PanelBody = twc(
  'div',
  `
    flex
    flex-col
    gap-3
    px-5
    pt-3
    pb-5
  `,
);

export const PanelEmpty = twc(
  'p',
  `
    m-0
    py-4
    text-center
    text-sm
    text-fg-muted
  `,
);

export const RowList = twc(
  'ul',
  `
    m-0
    p-0
    list-none
    flex
    flex-col
    divide-y
    divide-line
  `,
);

export const RowItem = twc(
  'li',
  `
    flex
    flex-wrap
    items-center
    gap-3
    py-3
    first:pt-0
    last:pb-0
  `,
);

export const RowMain = twc(
  'div',
  `
    flex
    flex-col
    min-w-0
    flex-1
    basis-40
  `,
);

export const RowTitle = twc(
  'a',
  `
    truncate
    text-sm
    font-semibold
    text-fg
    no-underline
    hover:text-accent
  `,
);

export const RowSection = twc(
  'div',
  `
    flex
    flex-col
    gap-3
    border-b
    border-line
    pb-4
  `,
);

export const RowSectionTitle = twc(
  'span',
  `
    text-xs
    font-medium
    text-fg-muted
  `,
);

export const RowName = twc(
  'span',
  `
    truncate
    text-sm
    font-semibold
    text-fg
  `,
);

export const RowMeta = twc(
  'span',
  `
    truncate
    text-xs
    text-fg-muted
  `,
);

export const RowControls = twc(
  'div',
  `
    flex
    items-center
    gap-2
    shrink-0
  `,
);

export const Stats = twc(
  'dl',
  `
    grid
    grid-cols-2
    gap-x-6
    gap-y-3
    m-0
  `,
);

export const StatLabel = twc(
  'dt',
  `
    text-xs
    text-fg-muted
  `,
);

export const StatValue = twc(
  'dd',
  `
    m-0
    truncate
    text-sm
    font-medium
    text-fg
  `,
);

export const Shot = twc(
  'figure',
  `
    relative
    m-0
    overflow-hidden
    rounded-lg
    bg-sunken
    aspect-video
  `,
);

export const ShotImage = twc(
  'img',
  `
    block
    h-full
    w-full
    object-contain
  `,
);

export const ShotCaption = twc(
  'figcaption',
  `
    absolute
    inset-x-0
    bottom-0
    flex
    items-center
    justify-between
    gap-3
    px-3
    py-2
    text-xs
    text-fg-muted
    bg-sunken/80
    backdrop-blur
  `,
);

export const ShotEmpty = twc(
  'div',
  `
    grid
    h-full
    place-items-center
    text-sm
    text-fg-muted
  `,
);
