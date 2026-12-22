import { useLocation } from '@solidjs/router';
import {
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { changeStreamLost } from '@/api/changeStream';
import { GatewayNotice } from '@/components/GatewayNotice';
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
} from '@/components/shell';
import { Button } from '@/components/ui/Button';
import { Muted } from '@/components/ui/text';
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
    href: '/screens',
    label: 'Screens',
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

const titleForPath = (path: string): string => {
  const match = navItems
    .filter((item) => (item.href === '/'
      ? path === '/'
      : path === item.href || path.startsWith(`${item.href}/`)))
    .sort((
      a,
      b,
    ) => b.href.length - a.href.length)[0];
  return match?.label ?? '';
};

export function Layout(props: { children?: JSX.Element }): JSX.Element {
  const session = useSession();
  const location = useLocation();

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
              <Muted>Live updates lost, reconnecting…</Muted>
            </Show>
            <Muted>
              <Show
                when={session.token() !== null}
                fallback="No token (loopback / auth off)"
              >
                Authenticated
              </Show>
            </Muted>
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
    </AppShell>
  );
}
