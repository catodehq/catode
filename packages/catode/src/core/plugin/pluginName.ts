const MAX_LENGTH = 256;

export const PLUGIN_NAME_RULE = 'it must be alphanumeric, optionally with `-` or `_` in the middle';

/** A plugin's name becomes its config key, its channels' prefix and a URL segment. */
export function isValidPluginName(name: string): boolean {
  return name.length <= MAX_LENGTH && /^[a-zA-Z0-9](?:[a-zA-Z0-9_-]*[a-zA-Z0-9])?$/.test(name);
}
