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
