import { vi } from 'vitest';
import type { Logger } from '@/core/logger';

/** A logger whose methods are spies; `child` returns the same logger. */
export function fakeLogger(): Logger {
  const logger = {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    trace: vi.fn(),
    fatal: vi.fn(),
    child: () => logger,
  };
  return logger as unknown as Logger;
}
