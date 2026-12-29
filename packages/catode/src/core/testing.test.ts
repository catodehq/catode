import {
  expect,
  it,
} from 'vitest';
import { cmd } from '@/core/command';
import { createTestHarness } from '@/core/testing';
import { z } from '@/core/zod';

it(
  'has the commands of the settings and the scheduler, as a gateway has',
  async () => {
    const harness = await createTestHarness();
    try {
      harness.pluginContextFor('board').settings.register(z.object({ title: z.string().default('Now serving') }));

      await harness.commands.execute(cmd(
        'settings:set',
        {
          plugin: 'board',
          patch: { title: 'Next' },
        },
      ));
      await harness.commands.execute(cmd(
        'scheduler:cancel',
        { id: 'board:none' },
      ));

      expect(harness.settings.get('board')).toEqual({ title: 'Next' });
    } finally {
      await harness.cleanup();
    }
  },
);
