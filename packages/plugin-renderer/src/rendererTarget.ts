export function isTargetedRenderer(
  target: { renderer?: string | undefined } | undefined,
  rendererName: string,
): boolean {
  return target?.renderer === undefined || target.renderer === rendererName;
}
