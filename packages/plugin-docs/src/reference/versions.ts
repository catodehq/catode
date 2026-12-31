import { reference } from './index';

const [
  major,
  minor,
] = reference.version.split('.').map(Number) as [number, number];

/** The first release of the current minor version, for example 0.7.0 if Catode is at 0.7.2. */
export const minorRelease = `${major}.${minor}.0`;

/** The minor release after the current one. */
export const nextMinorRelease = `${major}.${minor + 1}.0`;
