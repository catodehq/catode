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
import { Dashboard } from '@/routes/dashboard/Dashboard';
import { LayoutCreate } from '@/routes/layouts/LayoutCreate';
import { LayoutDetail } from '@/routes/layouts/LayoutDetail';
import { LayoutsIndex } from '@/routes/layouts/LayoutsIndex';
import { LayoutsLayout } from '@/routes/layouts/LayoutsLayout';
import { Login } from '@/routes/Login';
import { OutputCreate } from '@/routes/outputs/OutputCreate';
import { OutputDetail } from '@/routes/outputs/OutputDetail';
import { OutputsIndex } from '@/routes/outputs/OutputsIndex';
import { OutputsLayout } from '@/routes/outputs/OutputsLayout';
import { ResourceCreate } from '@/routes/resource/ResourceCreate';
import { ResourceDetail } from '@/routes/resource/ResourceDetail';
import { ResourceIndex } from '@/routes/resource/ResourceIndex';
import { ResourceLayout } from '@/routes/resource/ResourceLayout';
import { ScriptCreate } from '@/routes/scripts/ScriptCreate';
import { ScriptDetail } from '@/routes/scripts/ScriptDetail';
import { ScriptsIndex } from '@/routes/scripts/ScriptsIndex';
import { ScriptsLayout } from '@/routes/scripts/ScriptsLayout';
import { PluginSettingsDetail } from '@/routes/settings/PluginSettingsDetail';
import { SettingsIndex } from '@/routes/settings/SettingsIndex';
import { SettingsLayout } from '@/routes/settings/SettingsLayout';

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
          path="/outputs"
          component={OutputsLayout}
        >
          <Route
            path="/"
            component={OutputsIndex}
          />
          <Route
            path="/new"
            component={OutputCreate}
          />
          <Route
            path="/:name"
            component={OutputDetail}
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
          path="/scripts"
          component={ScriptsLayout}
        >
          <Route
            path="/"
            component={ScriptsIndex}
          />
          <Route
            path="/new"
            component={ScriptCreate}
          />
          <Route
            path="/:name"
            component={ScriptDetail}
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
        <Route
          path="/:resource"
          component={ResourceLayout}
        >
          <Route
            path="/"
            component={ResourceIndex}
          />
          <Route
            path="/new"
            component={ResourceCreate}
          />
          <Route
            path="/:key"
            component={ResourceDetail}
          />
        </Route>
      </Route>
    </Router>
  );
}
