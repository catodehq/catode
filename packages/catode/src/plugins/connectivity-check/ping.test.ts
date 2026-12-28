import {
  chmod,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { ping } from './ping';

const FAKE_PING = `#!/bin/sh
printf '%s\\n' "$*" > "$(dirname "$0")/args"
for last; do :; done
case "$last" in
  answers.test) exit 0 ;;
  silent.test) exit 1 ;;
  unknown.test) echo "ping: unknown.test: Name or service not known" >&2; exit 2 ;;
  slow.test) exec sleep 30 ;;
esac
`;

describe(
  'ping',
  () => {
    let dir: string;

    const installFakePing = async (): Promise<void> => {
      const path = join(
        dir,
        'ping',
      );
      await writeFile(
        path,
        FAKE_PING,
      );
      await chmod(
        path,
        0o755,
      );
    };

    beforeEach(async () => {
      dir = await mkdtemp(join(
        tmpdir(),
        'catode-ping-',
      ));
      vi.stubEnv(
        'PATH',
        `${dir}:/usr/bin:/bin`,
      );
    });

    afterEach(async () => {
      vi.unstubAllEnvs();
      await rm(
        dir,
        {
          recursive: true,
          force: true,
        },
      );
    });

    it(
      'is true when ping exits with 0, and asks for one packet without name lookups',
      async () => {
        await installFakePing();
        expect(await ping(
          'answers.test',
          new AbortController().signal,
        )).toBe(true);
        expect((await readFile(
          join(
            dir,
            'args',
          ),
          'utf8',
        )).trim()).toBe('-n -c 1 -W 5 answers.test');
      },
    );

    it.each([
      'silent.test',
      'unknown.test',
    ])(
      'is false when ping exits with an error (%s)',
      async (host) => {
        await installFakePing();
        expect(await ping(
          host,
          new AbortController().signal,
        )).toBe(false);
      },
    );

    it(
      'is false, and ends the ping, when it is told to stop',
      async () => {
        await installFakePing();
        const stop = new AbortController();
        const pending = ping(
          'slow.test',
          stop.signal,
        );
        setTimeout(
          () => stop.abort(),
          50,
        );
        expect(await pending).toBe(false);
      },
    );

    it(
      'rejects when there is no ping program to start',
      async () => {
        vi.stubEnv(
          'PATH',
          dir,
        );
        await expect(ping(
          'answers.test',
          new AbortController().signal,
        )).rejects.toMatchObject({
          name: 'PingNotStartedError',
          message: expect.stringContaining('The ping program could not be started') as string,
        });
      },
    );
  },
);
