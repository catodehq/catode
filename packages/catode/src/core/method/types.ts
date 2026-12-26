import type { MethodMap } from '@catode/catode';

export type MethodSet = Record<string, (...args: never[]) => unknown>;

export type PluginMethods = {
  readonly [P in keyof MethodMap]: Readonly<MethodMap[P]>;
};
