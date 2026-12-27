export const NAME_MAX_LENGTH = 256;

/** Lower-case letters and digits in groups joined by single dashes: `restaurant-menu`. Without anchors, so a larger pattern can contain it. */
export const NAME_PATTERN_SOURCE = '[a-z0-9]+(?:-[a-z0-9]+)*';

export const NAME_PATTERN = new RegExp(`^${NAME_PATTERN_SOURCE}$`);

export const NAME_RULE = 'lower-case letters and digits, optionally joined by single dashes (`restaurant-menu`)';

export function isValidName(name: string): boolean {
  return name.length <= NAME_MAX_LENGTH && NAME_PATTERN.test(name);
}
