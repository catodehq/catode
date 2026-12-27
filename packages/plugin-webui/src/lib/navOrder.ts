const SIDEBAR_ORDER = [
  '/',
  '/managed-channels',
  '/outputs',
  '/layouts',
  '/scripts',
];

const TAB_ORDER = [
  '/',
  '/outputs',
  '/layouts',
  '/managed-channels',
];

type Addressed = { href: string };

const rank = (item: Addressed): number => {
  const index = SIDEBAR_ORDER.indexOf(item.href);
  return index === -1 ? SIDEBAR_ORDER.length : index;
};

/** The entries in sidebar order: the addresses the web UI places, then every other entry as it was given. */
export const inSidebarOrder = <T extends Addressed>(items: readonly T[]): T[] => [...items].sort((
  a,
  b,
) => rank(a) - rank(b));

/** The entries the tab bar of a narrow screen shows, in its order. */
export const tabsOf = <T extends Addressed>(items: readonly T[]): T[] => TAB_ORDER.flatMap((href) => items.filter((item) => item.href === href));

/** The entries a narrow screen shows in the More sheet. */
export const beyondTabs = <T extends Addressed>(items: readonly T[]): T[] => items.filter((item) => !TAB_ORDER.includes(item.href));
