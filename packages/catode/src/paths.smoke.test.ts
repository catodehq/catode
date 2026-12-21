import {
  describe,
  it,
  expect,
} from 'vitest';
import { EventBus } from '@/core/events';
import { createLogger } from '@/core/logger';
import { Store } from '@/core/storage';
import { VERSION } from '@/index';

const noopOnError = (): void => undefined;

describe(
  '@/ path alias',
  () => {
    it(
      'resolves @/core/events barrel',
      () => {
        expect(new EventBus({ onError: noopOnError })).toBeInstanceOf(EventBus);
      },
    );

    it(
      'resolves @/core/storage barrel',
      () => {
        const bus = new EventBus({ onError: noopOnError });
        const logger = createLogger({ level: 'silent' });
        expect(new Store(
          bus,
          '/tmp/catode-paths-smoke',
          { logger },
        )).toBeInstanceOf(Store);
      },
    );

    it(
      'resolves @/index',
      () => {
        expect(VERSION).toBeTypeOf('string');
      },
    );
  },
);
