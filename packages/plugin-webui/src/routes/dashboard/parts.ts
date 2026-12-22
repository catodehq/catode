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
    p-6
    rounded-xl
    border
    border-ctp-surface0
    bg-linear-to-br
    from-ctp-surface0/70
    via-ctp-mantle
    to-ctp-crust
  `,
);

export const HeroName = twc(
  'h2',
  `
    m-0
    text-3xl
    font-bold
    tracking-tight
    text-ctp-text
  `,
);

export const HeroSub = twc(
  'p',
  `
    m-0
    mt-1
    text-sm
    text-ctp-subtext0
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
    border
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
          border-ctp-surface1
          bg-ctp-surface0/60
          text-ctp-subtext1
        `,
        ok: `
          border-ctp-green/40
          bg-ctp-green/15
          text-ctp-green
        `,
        warn: `
          border-ctp-peach/40
          bg-ctp-peach/15
          text-ctp-peach
        `,
        bad: `
          border-ctp-red/40
          bg-ctp-red/15
          text-ctp-red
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
    grid-cols-1
    gap-6
    xl:grid-cols-3
  `,
);

export const Panel = twc(
  'section',
  `
    flex
    flex-col
    min-w-0
    rounded-xl
    border
    border-ctp-surface0
    bg-ctp-mantle
    shadow-lg
    shadow-ctp-crust/40
  `,
  {
    variants: {
      span: {
        one: '',
        two: `
          xl:col-span-2
        `,
        three: `
          xl:col-span-3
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
    px-5
    py-3
    border-b
    border-ctp-surface0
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
    uppercase
    tracking-wide
    text-ctp-subtext1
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
    p-5
  `,
);

export const PanelEmpty = twc(
  'p',
  `
    m-0
    py-4
    text-center
    text-sm
    text-ctp-subtext0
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
    divide-ctp-surface0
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
    font-medium
    text-ctp-text
    no-underline
    hover:text-ctp-blue
  `,
);

export const RowMeta = twc(
  'span',
  `
    truncate
    text-xs
    text-ctp-subtext0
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
    uppercase
    tracking-wide
    text-ctp-subtext0
  `,
);

export const StatValue = twc(
  'dd',
  `
    m-0
    truncate
    text-sm
    font-medium
    text-ctp-text
  `,
);

export const Shot = twc(
  'figure',
  `
    relative
    m-0
    overflow-hidden
    rounded-lg
    border
    border-ctp-surface0
    bg-ctp-crust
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
    text-ctp-subtext1
    bg-ctp-crust/80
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
    text-ctp-subtext0
  `,
);
