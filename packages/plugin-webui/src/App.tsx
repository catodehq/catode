import {
  Route,
  Router,
} from '@solidjs/router';
import type { JSX } from 'solid-js';
import { AuthProvider } from '@/auth/AuthProvider';
import { Layout } from '@/components/Layout';
import { ChannelCreate } from '@/routes/channels/ChannelCreate';
import { ChannelDetail } from '@/routes/channels/ChannelDetail';
import { ChannelsIndex } from '@/routes/channels/ChannelsIndex';
import { ChannelsLayout } from '@/routes/channels/ChannelsLayout';
import { CronCreate } from '@/routes/cron/CronCreate';
import { CronDetail } from '@/routes/cron/CronDetail';
import { CronIndex } from '@/routes/cron/CronIndex';
import { CronLayout } from '@/routes/cron/CronLayout';
import { Dashboard } from '@/routes/dashboard/Dashboard';
import { LayoutCreate } from '@/routes/layouts/LayoutCreate';
import { LayoutDetail } from '@/routes/layouts/LayoutDetail';
import { LayoutsIndex } from '@/routes/layouts/LayoutsIndex';
import { LayoutsLayout } from '@/routes/layouts/LayoutsLayout';
import { Login } from '@/routes/Login';
import { ScreenCreate } from '@/routes/screens/ScreenCreate';
import { ScreenDetail } from '@/routes/screens/ScreenDetail';
import { ScreensIndex } from '@/routes/screens/ScreensIndex';
import { ScreensLayout } from '@/routes/screens/ScreensLayout';
import { PluginSettingsDetail } from '@/routes/settings/PluginSettingsDetail';
import { SettingsIndex } from '@/routes/settings/SettingsIndex';
import { SettingsLayout } from '@/routes/settings/SettingsLayout';
import { WebhookCreate } from '@/routes/webhooks/WebhookCreate';
import { WebhookDetail } from '@/routes/webhooks/WebhookDetail';
import { WebhooksIndex } from '@/routes/webhooks/WebhooksIndex';
import { WebhooksLayout } from '@/routes/webhooks/WebhooksLayout';

const Root = (props: { children?: JSX.Element }): JSX.Element => (
  <AuthProvider>{props.children}</AuthProvider>
);

export function App(): JSX.Element {
  return (
    <Router root={Root}>
      <Route
        path="/login"
        component={Login}
      />
      <Route
        path="/"
        component={Layout}
      >
        <Route
          path="/"
          component={Dashboard}
        />
        <Route
          path="/channels"
          component={ChannelsLayout}
        >
          <Route
            path="/"
            component={ChannelsIndex}
          />
          <Route
            path="/new"
            component={ChannelCreate}
          />
          <Route
            path="/:name"
            component={ChannelDetail}
          />
        </Route>
        <Route
          path="/screens"
          component={ScreensLayout}
        >
          <Route
            path="/"
            component={ScreensIndex}
          />
          <Route
            path="/new"
            component={ScreenCreate}
          />
          <Route
            path="/:name"
            component={ScreenDetail}
          />
        </Route>
        <Route
          path="/layouts"
          component={LayoutsLayout}
        >
          <Route
            path="/"
            component={LayoutsIndex}
          />
          <Route
            path="/new"
            component={LayoutCreate}
          />
          <Route
            path="/:name"
            component={LayoutDetail}
          />
        </Route>
        <Route
          path="/cron"
          component={CronLayout}
        >
          <Route
            path="/"
            component={CronIndex}
          />
          <Route
            path="/new"
            component={CronCreate}
          />
          <Route
            path="/:name"
            component={CronDetail}
          />
        </Route>
        <Route
          path="/webhooks"
          component={WebhooksLayout}
        >
          <Route
            path="/"
            component={WebhooksIndex}
          />
          <Route
            path="/new"
            component={WebhookCreate}
          />
          <Route
            path="/:name"
            component={WebhookDetail}
          />
        </Route>
        <Route
          path="/settings"
          component={SettingsLayout}
        >
          <Route
            path="/"
            component={SettingsIndex}
          />
          <Route
            path="/:plugin"
            component={PluginSettingsDetail}
          />
        </Route>
      </Route>
    </Router>
  );
}
