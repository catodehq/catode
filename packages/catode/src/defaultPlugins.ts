import type { Plugin } from '@/core/plugin';
import { plugin as addressesPlugin } from '@/plugins/addresses';
import { plugin as authPlugin } from '@/plugins/auth';
import { plugin as certsPlugin } from '@/plugins/certs';
import { plugin as channelsPlugin } from '@/plugins/channels';
import { plugin as connectivityCheckPlugin } from '@/plugins/connectivity-check';
import { plugin as cronPlugin } from '@/plugins/cron';
import { plugin as devHttpPlugin } from '@/plugins/dev-http';
import { plugin as hostControlPlugin } from '@/plugins/host-control';
import { plugin as hostInfoPlugin } from '@/plugins/host-info';
import { plugin as layersPlugin } from '@/plugins/layers';
import { plugin as layoutsPlugin } from '@/plugins/layouts';
import { plugin as lockPlugin } from '@/plugins/lock';
import { plugin as managedChannelsPlugin } from '@/plugins/managed-channels';
import { plugin as mockRendererPlugin } from '@/plugins/mock-renderer';
import { plugin as mqttPlugin } from '@/plugins/mqtt';
import { plugin as notificationsPlugin } from '@/plugins/notifications';
import { plugin as outputsPlugin } from '@/plugins/outputs';
import { plugin as rendererBridgePlugin } from '@/plugins/renderer-bridge';
import { plugin as restApiPlugin } from '@/plugins/rest-api';
import { plugin as screenshotsPlugin } from '@/plugins/screenshots';
import { plugin as scriptsPlugin } from '@/plugins/scripts';
import { plugin as servicesPlugin } from '@/plugins/services';
import { plugin as webhooksPlugin } from '@/plugins/webhooks';

export const defaultPlugins: readonly Plugin[] = [
  addressesPlugin,
  channelsPlugin,
  managedChannelsPlugin,
  outputsPlugin,
  layoutsPlugin,
  layersPlugin,
  lockPlugin,
  notificationsPlugin,
  cronPlugin,
  screenshotsPlugin,
  certsPlugin,
  authPlugin,
  rendererBridgePlugin,
  mockRendererPlugin,
  scriptsPlugin,
  webhooksPlugin,
  hostInfoPlugin,
  hostControlPlugin,
  servicesPlugin,
  connectivityCheckPlugin,
  restApiPlugin,
  mqttPlugin,
  devHttpPlugin,
];
