const sansTypography = (): string => `
  font-family: sans-serif;
  text-transform: uppercase;
`;

const monoTypography = (): string => `
  font-family: monospace;
  text-transform: uppercase;
`;

const boldTypography = (): string => `
  font-weight: bold;
`;

const mediumTypography = (): string => `
  font-size: 0.5em;
`;

const largeTypography = (): string => `
  font-size: 1em;
`;

export const mediumBoldTypography = (): string => `
  ${sansTypography()}
  ${mediumTypography()}
  ${boldTypography()}
`;

export const mediumBoldMonoTypography = (): string => `
  ${monoTypography()}
  ${mediumTypography()}
  ${boldTypography()}
`;

export const largeBoldTypography = (): string => `
  ${sansTypography()}
  ${largeTypography()}
  ${boldTypography()}
`;
