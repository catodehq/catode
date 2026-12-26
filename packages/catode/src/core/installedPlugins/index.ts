export {
  inspectInstalledPlugins,
  loadInstalledPlugins,
} from './load';
export type {
  InstalledPlugin,
  LoadInstalledPluginsOptions,
  PluginLoadFailure,
} from './load';
export {
  installPlugin,
  removePlugin,
  setPluginEnabled,
} from './manage';
export {
  findHostRoot,
  HOST_PACKAGE,
} from './host';
export {
  installationNpmrc,
  runNpmIn,
} from './npm';
export {
  formatPluginUpdates,
  npmPluginSource,
  updateInstalledPlugins,
} from './update';
export type {
  PluginSource,
  PluginUpdate,
  UpdatePluginsOptions,
} from './update';
export {
  dataDirFor,
  pluginsDirFor,
  resolvePluginsDir,
} from './registry';
