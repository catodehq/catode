import type {
  Layout,
  OutputEntry,
} from '@/api/types';
import type { ComboboxOption } from '@/lib/filterOptions';
import { FLASH_PREFIX } from '@/routes/outputs/context';

const NOT_DISPLAYED = 'nothing displayed yet';

export type KnownOutputs = {
  outputs: readonly OutputEntry[];
  layouts: readonly Layout[];
  otherAreaOutputs: readonly string[];
};

const byName = (
  a: string,
  b: string,
): number => a.localeCompare(b);

/** The outputs an area can be pointed at: the one named like it, those that exist, then those other areas name. */
export function outputOptions(
  areaKey: string,
  known: KnownOutputs,
): ComboboxOption[] {
  const key = areaKey.trim();
  const channels = new Map(known.outputs
    .filter((output) => !output.name.startsWith(FLASH_PREFIX))
    .map((output) => [
      output.name,
      output.channel,
    ]));
  const named = new Set([
    ...known.layouts.flatMap((layout) => Object.values(layout.areas).map((area) => area.output)),
    ...known.otherAreaOutputs,
  ].filter((name) => name !== '' && !name.startsWith(FLASH_PREFIX) && !channels.has(name)));

  const sameAsName: ComboboxOption = key === ''
    ? {
        value: '',
        label: 'Same as area name',
      }
    : {
        value: '',
        label: `Same as area name (${key})`,
        note: channels.get(key) ?? NOT_DISPLAYED,
      };
  return [
    sameAsName,
    ...[...channels.keys()].filter((name) => name !== key).sort(byName).map((name) => ({
      value: name,
      note: channels.get(name),
    })),
    ...[...named].filter((name) => name !== key).sort(byName).map((name) => ({
      value: name,
      note: NOT_DISPLAYED,
    })),
  ];
}

export function isUndisplayed(
  output: string,
  outputs: readonly OutputEntry[],
): boolean {
  return output !== ''
    && !output.startsWith(FLASH_PREFIX)
    && !outputs.some((entry) => entry.name === output);
}
