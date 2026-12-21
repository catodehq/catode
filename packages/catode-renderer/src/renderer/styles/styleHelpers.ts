// Return plain CSS strings, not css`...` — that helper returns a class name; interpolating it injects garbage into the rule body.

export const fixedStyle = (
  x: number,
  y: number,
  w: number,
  h: number,
): string => `
  position: fixed;
  top: ${String(y)}vh;
  left: ${String(x)}vw;
  width: ${String(w)}vw;
  height: ${String(h)}vh;
`;

export const areaStyle = (
  x: number,
  y: number,
  w: number,
  h: number,
): string => `
  position: absolute;
  top: ${String(y)}%;
  left: ${String(x)}%;
  width: ${String(w)}%;
  height: ${String(h)}%;
`;

export const fullsizeStyle = (): string => `
  position: absolute;
  top: 0px;
  bottom: 0px;
  left: 0px;
  right: 0px;
`;

export const centeredStyle = (): string => `
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
`;

export const disabledStyle = (): string => `
  pointer-events: none;
  cursor: none;
`;
