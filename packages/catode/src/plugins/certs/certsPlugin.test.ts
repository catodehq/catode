import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { PluginManager } from '@/core/plugin';
import {
  createTestHarness,
  removeTestDataDir,
} from '@/core/testing';
import { certsPlugin } from './certsPlugin';
import { hexToElectronFingerprint } from './fetchCertificate';
import type { CertsState } from './types';

const VALID_FINGERPRINT = 'sha256/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
const OTHER_FINGERPRINT = 'sha256/BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=';

describe(
  'CertsPlugin',
  () => {
    let dataDir: string;

    beforeEach(() => {
      dataDir = '';
    });

    afterEach(async () => {
      if (dataDir) {
        await removeTestDataDir(dataDir);
      }
    });

    it(
      'stores a cert and stamps addedAt server-side',
      async () => {
        const harness = await createTestHarness({
          prefix: 'catode-certs-',
          plugins: [certsPlugin],
        });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(certsPlugin);
        await manager.startAll();

        await harness.commands.execute({
          'certs:create': {
            name: 'self-signed',
            fingerprint: VALID_FINGERPRINT,
          },
        });

        const state = harness.store.slice<CertsState>('certs').get();
        expect(state['self-signed']?.fingerprint).toBe(VALID_FINGERPRINT);
        expect(state['self-signed']?.addedAt).toMatch(/^\d{4}-/);
      },
    );

    it(
      'rejects duplicate cert names',
      async () => {
        const harness = await createTestHarness({
          prefix: 'catode-certs-',
          plugins: [certsPlugin],
        });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(certsPlugin);
        await manager.startAll();

        await harness.commands.execute({
          'certs:create': {
            name: 'one',
            fingerprint: VALID_FINGERPRINT,
          },
        });
        await expect(harness.commands.execute({
          'certs:create': {
            name: 'one',
            fingerprint: OTHER_FINGERPRINT,
          },
        })).rejects.toThrow(/already exists/);
      },
    );

    it(
      'rejects malformed fingerprints',
      async () => {
        const harness = await createTestHarness({
          prefix: 'catode-certs-',
          plugins: [certsPlugin],
        });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(certsPlugin);
        await manager.startAll();

        await expect(harness.commands.execute({
          'certs:create': {
            name: 'bad',
            fingerprint: 'definitely-not-a-fingerprint',
          },
        })).rejects.toThrow(/Invalid args/);
      },
    );

    it(
      'rejects invalid names at the Zod boundary',
      async () => {
        const harness = await createTestHarness({
          prefix: 'catode-certs-',
          plugins: [certsPlugin],
        });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(certsPlugin);
        await manager.startAll();

        await expect(harness.commands.execute({
          'certs:create': {
            name: '-leading-dash',
            fingerprint: VALID_FINGERPRINT,
          },
        })).rejects.toThrow(/Invalid args/);
      },
    );

    it(
      'deletes a cert',
      async () => {
        const harness = await createTestHarness({
          prefix: 'catode-certs-',
          plugins: [certsPlugin],
        });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(certsPlugin);
        await manager.startAll();

        await harness.commands.execute({
          'certs:create': {
            name: 'gone',
            fingerprint: VALID_FINGERPRINT,
          },
        });
        await harness.commands.execute({
          'certs:delete': { name: 'gone' },
        });

        const state = harness.store.slice<CertsState>('certs').get();
        expect(state['gone']).toBeUndefined();
      },
    );

    it(
      'rejects deletes for unknown certs',
      async () => {
        const harness = await createTestHarness({
          prefix: 'catode-certs-',
          plugins: [certsPlugin],
        });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(certsPlugin);
        await manager.startAll();

        await expect(harness.commands.execute({
          'certs:delete': { name: 'ghost' },
        })).rejects.toThrow(/not found/);
      },
    );

    it(
      'persists certs across restart',
      async () => {
        const first = await createTestHarness({
          prefix: 'catode-certs-',
          plugins: [certsPlugin],
        });
        dataDir = first.dataDir;
        const manager = new PluginManager(first.managerContext);
        manager.register(certsPlugin);
        await manager.startAll();

        await first.commands.execute({
          'certs:create': {
            name: 'survivor',
            fingerprint: VALID_FINGERPRINT,
          },
        });
        await first.store.flush();

        const second = await createTestHarness({
          prefix: 'catode-certs-',
          dataDir,
          plugins: [certsPlugin],
        });
        const restarted = new PluginManager(second.managerContext);
        restarted.register(certsPlugin);
        await restarted.setupAll();
        await second.store.rehydrate();
        await restarted.startAll();

        const state = second.store.slice<CertsState>('certs').get();
        expect(state['survivor']?.fingerprint).toBe(VALID_FINGERPRINT);
      },
    );

    it(
      'import refuses a URL that is not https, as invalid arguments',
      async () => {
        const harness = await createTestHarness({
          prefix: 'catode-certs-',
          plugins: [certsPlugin],
        });
        dataDir = harness.dataDir;
        const manager = new PluginManager(harness.managerContext);
        manager.register(certsPlugin);
        await manager.startAll();

        await expect(harness.commands.execute({
          'certs:import': {
            name: 'plain',
            url: 'http://example.com/',
          },
        })).rejects.toMatchObject({
          name: 'InvalidCommandArgsError',
          kind: 'invalid',
          message: expect.stringContaining('url: Must be an https:// URL'),
        });
      },
    );

    it(
      'tools: contributes a `certs` CLI tool',
      () => {
        expect(certsPlugin.tools).toHaveLength(1);
        expect(certsPlugin.tools?.[0]?.name).toBe('certs');
      },
    );

    describe(
      'hexToElectronFingerprint',
      () => {
        it(
          'converts colon-separated uppercase hex to sha256/base64',
          () => {
            const hex = Array.from(
              { length: 32 },
              () => '00',
            ).join(':');
            expect(hexToElectronFingerprint(hex)).toBe(VALID_FINGERPRINT);
          },
        );

        it(
          'accepts hex without colons',
          () => {
            const hex = '00'.repeat(32);
            expect(hexToElectronFingerprint(hex)).toBe(VALID_FINGERPRINT);
          },
        );
      },
    );
  },
);
