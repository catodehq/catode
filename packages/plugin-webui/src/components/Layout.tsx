import { useLocation } from '@solidjs/router';
import {
  createEffect,
  createSignal,
  For,
  onCleanup,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { changeStreamLost } from '@/api/changeStream';
import { system } from '@/api/resources';
import { GatewayNotice } from '@/components/GatewayNotice';
import {
  AppShell,
  ContentHeader,
  ContentHeaderActions,
  ContentHeaderNote,
  ContentHeaderTitle,
  ContentRegion,
  GatewayName,
  GatewayNameText,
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
  prefs,
  setPrefs,
} from '@/stores/prefs';
import { useSession } from '@/stores/session';

type NavItem = {
  href: string;
  label: string;
  icon: string;
};

const navItems: NavItem[] = [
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
    href: '/cron',
    label: 'Cron',
    icon: 'schedule',
  },
  {
    href: '/webhooks',
    label: 'Webhooks',
    icon: 'webhook',
  },
  {
    href: '/settings',
    label: 'Settings',
    icon: 'settings',
  },
];

const TAB_ORDER = [
  '/',
  '/outputs',
  '/layouts',
  '/channels',
];

const tabItems = TAB_ORDER.flatMap((href) => navItems.filter((item) => item.href === href));
const moreItems = navItems.filter((item) => !TAB_ORDER.includes(item.href));

const isCurrent = (
  item: NavItem,
  path: string,
): boolean => (item.href === '/'
  ? path === '/'
  : path === item.href || path.startsWith(`${item.href}/`));

const titleForPath = (path: string): string => navItems.find((item) => isCurrent(
  item,
  path,
))?.label ?? '';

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
  const session = useSession();
  const location = useLocation();

  const [
    moreOpen,
    setMoreOpen,
  ] = createSignal(false);

  const gateway = createLiveResource(
    system.info,
    [],
  );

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
          <For each={navItems}>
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
            <Show when={changeStreamLost()}>
              <ContentHeaderNote>Live updates lost, reconnecting…</ContentHeaderNote>
            </Show>
            <Show when={gateway() !== undefined || changeStreamLost()}>
              <GatewayName
                isLost={changeStreamLost()}
                title={changeStreamLost() ? 'Live updates lost, reconnecting…' : 'Connected gateway'}
              >
                <MaterialSymbol
                  size={16}
                  symbol={changeStreamLost() ? 'sync_problem' : 'dns'}
                />
                <GatewayNameText>{gateway()?.name ?? 'Not connected'}</GatewayNameText>
              </GatewayName>
            </Show>
            <ContentHeaderNote>
              <Show
                when={session.token() !== null}
                fallback="No token (loopback / auth off)"
              >
                Authenticated
              </Show>
            </ContentHeaderNote>
            <Show when={session.token() !== null}>
              <Button
                renderAs="button"
                layout="ghost"
                size="lg"
                label="Sign out"
                onClick={() => session.clearToken()}
              />
            </Show>
          </ContentHeaderActions>
        </ContentHeader>
        <GatewayNotice />
        <MainArea>{props.children}</MainArea>
      </ContentRegion>

      <Show when={moreOpen()}>
        <TabSheet>
          <For each={moreItems}>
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
          isActive={moreOpen() || moreItems.some((item) => isCurrent(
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
