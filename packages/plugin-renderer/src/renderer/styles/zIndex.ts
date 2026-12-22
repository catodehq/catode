const LAYOUT = 1;
const FLASH = 2;
const NOTIFICATIONS = 3;
const LOCK_SCREEN = 4;
const EMERGENCY_NOTIFICATIONS = 5;
const STATUS = 6;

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

export const zNotifications = (subIndex: number = 0): string => `
  z-index: ${getIndex(
    NOTIFICATIONS,
    subIndex,
  )};
`;

export const zLockScreen = (subIndex: number = 0): string => `
  z-index: ${getIndex(
    LOCK_SCREEN,
    subIndex,
  )};
`;

export const zEmergencyNotifications = (subIndex: number = 0): string => `
  z-index: ${getIndex(
    EMERGENCY_NOTIFICATIONS,
    subIndex,
  )};
`;

export const zStatus = (subIndex: number = 0): string => `
  z-index: ${getIndex(
    STATUS,
    subIndex,
  )};
`;
