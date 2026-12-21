// A leaf so the plugin loader can reserve these without importing the tools themselves.
export const BUILTIN_TOOL_NAMES: readonly string[] = [
  'gateway',
  'doctor',
  'repl',
  'plugins',
  'update',
];
