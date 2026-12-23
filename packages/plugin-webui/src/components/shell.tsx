import { A } from '@solidjs/router';
import { twc } from '@/styles/twc';

export const AppShell = twc(
  'div',
  `
    flex
    flex-col
    md:flex-row
    h-dvh
    w-screen
    overflow-hidden
    bg-ground
    text-fg
  `,
);

export const NavColumn = twc(
  'div',
  `
    hidden
    md:flex
    shrink-0
    flex-col
    bg-surface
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
    min-h-0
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
    px-4
    md:px-6
    bg-bar
  `,
);

export const ContentHeaderTitle = twc(
  'h1',
  `
    shrink-0
    truncate
    text-base
    font-semibold
  `,
);

export const ContentHeaderActions = twc(
  'div',
  `
    flex
    min-w-0
    items-center
    gap-3
  `,
);

export const GatewayName = twc(
  'span',
  `
    flex
    min-w-0
    items-center
    gap-1.5
    text-sm
    font-medium
  `,
  {
    variants: {
      isLost: {
        false: `
          text-fg
        `,
        true: `
          text-warn
        `,
      },
    },
  },
);

export const GatewayNameText = twc(
  'span',
  `
    truncate
  `,
);

export const MainArea = twc(
  'main',
  `
    flex
    flex-1
    @container/panes
    min-h-0
    min-w-0
    flex-row
    bg-ground
  `,
);

export const ContentColumn = twc(
  'div',
  `
    flex-1
    @container
    min-w-0
    p-3
    md:p-6
    overflow-y-auto
  `,
);

export const ContentHeaderNote = twc(
  'p',
  `
    hidden
    md:block
    shrink-0
    text-sm
    text-fg-muted
  `,
);

export const TabBar = twc(
  'nav',
  `
    grid
    md:hidden
    shrink-0
    grid-cols-5
    h-16
    border-t
    border-line
    bg-surface
  `,
);

const tabStyles = `
  flex
  flex-col
  items-center
  justify-center
  gap-1
  text-[11px]
  font-medium
  text-fg-muted
  no-underline
  cursor-pointer
`;

export const TabLink = twc(
  A,
  `
    ${tabStyles}
    [&.active]:text-accent
  `,
);

export const TabButton = twc(
  'button',
  tabStyles,
  {
    variants: {
      isActive: {
        true: `
          text-accent
        `,
      },
    },
  },
);

export const TabSheet = twc(
  'div',
  `
    flex
    md:hidden
    shrink-0
    flex-col
    gap-1
    border-t
    border-line
    bg-surface
    p-3
  `,
);
