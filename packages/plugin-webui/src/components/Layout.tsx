import { useLocation } from '@solidjs/router';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import {
  resources,
  system,
} from '@/api/resources';
import { GatewayNotice } from '@/components/GatewayNotice';
import { GatewayWidget } from '@/components/GatewayWidget';
import type { GatewayReading } from '@/components/GatewayWidget';
import {
  AppShell,
  ContentHeader,
  ContentHeaderActions,
  ContentHeaderTitle,
  ContentRegion,
  MainArea,
  NavColumn,
  NavHeader,
  Sidebar,
  TabBar,
  TabButton,
  TabLink,
  TabSheet,
} from '@/components/shell';
import { Button } from '@/components/ui/Button';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { createLiveResource } from '@/lib/createLiveResource';
import {
  pagedResources,
  PagesContext,
} from '@/routes/resource/pages';
import {
  prefs,
  setPrefs,
} from '@/stores/prefs';

type NavItem = {
  href: string;
  label: string;
  icon: string;
};

const ownItems: NavItem[] = [
  {
    href: '/',
    label: 'Dashboard',
    icon: 'dashboard',
  },
  {
    href: '/channels',
    label: 'Channels',
    icon: 'live_tv',
  },
  {
    href: '/outputs',
    label: 'Outputs',
    icon: 'cast',
  },
  {
    href: '/layouts',
    label: 'Layouts',
    icon: 'dashboard_customize',
  },
  {
    href: '/scripts',
    label: 'Scripts',
    icon: 'playlist_play',
  },
];

const settingsItem: NavItem = {
  href: '/settings',
  label: 'Settings',
  icon: 'settings',
};

const GENERATED_PAGE_ICON = 'list_alt';

const TAB_ORDER = [
  '/',
  '/outputs',
  '/layouts',
  '/channels',
];

const tabItems = TAB_ORDER.flatMap((href) => ownItems.filter((item) => item.href === href));

const isCurrent = (
  item: NavItem,
  path: string,
): boolean => (item.href === '/'
  ? path === '/'
  : path === item.href || path.startsWith(`${item.href}/`));

const APP_NAME = 'catode';

const windowTitle = (
  gateway: string | undefined,
  page: string,
): string => [
  gateway,
  page,
  APP_NAME,
].filter((part) => part !== undefined && part !== '').join(' · ');

export function Layout(props: { children?: JSX.Element }): JSX.Element {
  const location = useLocation();

  const [
    moreOpen,
    setMoreOpen,
  ] = createSignal(false);

  const gateway = createLiveResource(
    async (): Promise<GatewayReading> => ({
      ...await system.info(),
      readAt: Date.now(),
    }),
    [],
  );

  // No slices: the listing depends on who is asking, and the stream reconnects when that changes.
  const described = createLiveResource(
    resources.describe,
    [],
  );
  const pages = createMemo(() => pagedResources(described()));
  const navItems = createMemo((): NavItem[] => [
    ...ownItems,
    ...pages().map((resource) => ({
      href: `/${resource.name}`,
      label: resource.page.label,
      icon: resource.page.icon ?? GENERATED_PAGE_ICON,
    })),
    settingsItem,
  ]);
  const moreItems = () => navItems().filter((item) => !TAB_ORDER.includes(item.href));
  const titleForPath = (path: string): string => navItems().find((item) => isCurrent(
    item,
    path,
  ))?.label ?? '';

  createEffect(() => {
    document.title = windowTitle(
      gateway()?.name,
      titleForPath(location.pathname),
    );
  });
  onCleanup(() => {
    document.title = APP_NAME;
  });

  const toggleSidebar = () => {
    setPrefs(
      'sidebarCollapsed',
      !prefs.sidebarCollapsed,
    );
  };

  return (
    <AppShell>
      <NavColumn isCollapsed={prefs.sidebarCollapsed}>
        <NavHeader>
          <Button
            renderAs="button"
            layout="nav"
            msIcon={prefs.sidebarCollapsed ? 'menu' : 'menu_open'}
            onClick={toggleSidebar}
          />
          <Show when={!prefs.sidebarCollapsed}>
            catode
          </Show>
        </NavHeader>
        <Sidebar isCollapsed={prefs.sidebarCollapsed}>
          <For each={navItems()}>
            {(item) => (
              <Button
                renderAs="link"
                layout="nav-link"
                msIcon={item.icon}
                label={item.label}
                withHiddenLabel={prefs.sidebarCollapsed}
                href={item.href}
                end={item.href === '/'}
              />
            )}
          </For>
        </Sidebar>
      </NavColumn>

      <ContentRegion>
        <ContentHeader>
          <ContentHeaderTitle>{titleForPath(location.pathname)}</ContentHeaderTitle>
          <ContentHeaderActions>
            <GatewayWidget gateway={gateway()} />
          </ContentHeaderActions>
        </ContentHeader>
        <GatewayNotice />
        <PagesContext.Provider value={{
          pages,
          loading: () => described.loading,
        }}
        >
          <MainArea>{props.children}</MainArea>
        </PagesContext.Provider>
      </ContentRegion>

      <Show when={moreOpen()}>
        <TabSheet>
          <For each={moreItems()}>
            {(item) => (
              <Button
                renderAs="link"
                layout="nav-link"
                msIcon={item.icon}
                label={item.label}
                href={item.href}
                onClick={() => setMoreOpen(false)}
              />
            )}
          </For>
        </TabSheet>
      </Show>
      <TabBar aria-label="Main">
        <For each={tabItems}>
          {(item) => (
            <TabLink
              href={item.href}
              end={item.href === '/'}
              onClick={() => setMoreOpen(false)}
            >
              <MaterialSymbol
                size={24}
                symbol={item.icon}
              />
              {item.label}
            </TabLink>
          )}
        </For>
        <TabButton
          type="button"
          aria-expanded={moreOpen()}
          isActive={moreOpen() || moreItems().some((item) => isCurrent(
            item,
            location.pathname,
          ))}
          onClick={() => setMoreOpen(!moreOpen())}
        >
          <MaterialSymbol
            size={24}
            symbol="more_horiz"
          />
          More
        </TabButton>
      </TabBar>
    </AppShell>
  );
}
