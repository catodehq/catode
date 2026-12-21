import { twc } from '@/styles/twc';

export const AppShell = twc(
  'div',
  `
    flex
    flex-row
    h-screen
    w-screen
    overflow-hidden
    bg-ctp-mantle
    text-ctp-text
  `,
);

export const NavColumn = twc(
  'div',
  `
    flex
    shrink-0
    flex-col
    border-r
    border-ctp-surface0
  `,
  {
    variants: {
      isCollapsed: {
        false: `
          min-w-60
        `,
      },
    },
  },
);

export const NavHeader = twc(
  'div',
  `
    flex
    h-14
    shrink-0
    items-center
    gap-2
    px-3
    font-semibold
    bg-ctp-crust
  `,
);

export const Sidebar = twc(
  'nav',
  `
    flex
    grow
    shrink-0
    flex-col
    items-stretch
    gap-1
    p-3
  `,
  {
    variants: {
      isCollapsed: {
        true: `
          pr-1
        `,
      },
    },
  },
);

export const ContentRegion = twc(
  'div',
  `
    flex
    flex-1
    min-w-0
    flex-col
  `,
);

export const ContentHeader = twc(
  'div',
  `
    flex
    h-14
    shrink-0
    items-center
    justify-between
    gap-4
    px-6
    bg-ctp-crust
  `,
);

export const ContentHeaderTitle = twc(
  'h1',
  `
    truncate
    text-base
    font-semibold
  `,
);

export const ContentHeaderActions = twc(
  'div',
  `
    flex
    shrink-0
    items-center
    gap-3
  `,
);

export const MainArea = twc(
  'main',
  `
    flex
    flex-1
    min-h-0
    min-w-0
    flex-row
    bg-ctp-base
  `,
);

export const ContentColumn = twc(
  'div',
  `
    flex-1
    min-w-0
    p-6
    overflow-y-auto
  `,
);
