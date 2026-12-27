import {
  isValidName,
  NAME_RULE,
} from '@/core/name';

export const PLUGIN_NAME_RULE = `it must be ${NAME_RULE}`;

/** A plugin's name becomes its config key, its channels' prefix and a URL segment. */
export const isValidPluginName = isValidName;
