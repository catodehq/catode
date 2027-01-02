import type { LayerLevel } from '@catode/catode/wire';

const LAYOUT = 1;
const FLASH = 2;
const LEVELS: Record<LayerLevel, number> = {
  normal: 3,
  cover: 4,
  alert: 5,
};
const STATUS = 6;
const SPLASH = 7;

function getIndex(
  index: number,
  subIndex: number = 0,
): string {
  return `${String(index)}${String(subIndex).padStart(
    3,
    '0',
  )}`;
}

/*
 * The same stacking as data, for `PlacementScope`. A layout's areas and a flash are inside stacking
 * contexts of their own, so their ranks come after the layout's; a layer's level and rank are one
 * z-index at the root.
 */
export const layoutOrder = (rank: number): number[] => [
  LAYOUT,
  rank,
];

/** Inside an area: above the output the area shows. */
export const flashOrder = (): number[] => [FLASH];

export const levelOrder = (
  level: LayerLevel,
  rank: number,
): number[] => [
  LEVELS[level],
  rank,
];

export const zLayout = (subIndex: number): string => `
  z-index: ${getIndex(
    LAYOUT,
    subIndex,
  )};
`;

export const zFlash = (subIndex: number): string => `
  z-index: ${getIndex(
    FLASH,
    subIndex,
  )};
`;

export const zLevel = (
  level: LayerLevel,
  subIndex: number,
): string => `
  z-index: ${getIndex(
    LEVELS[level],
    subIndex,
  )};
`;

export const zStatus = (subIndex: number = 0): string => `
  z-index: ${getIndex(
    STATUS,
    subIndex,
  )};
`;

export const zSplash = (): string => `
  z-index: ${getIndex(SPLASH)};
`;
