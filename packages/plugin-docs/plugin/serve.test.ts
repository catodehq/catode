import {
  mkdir,
  mkdtemp,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from 'vitest';
import { serveSite } from './serve';

describe(
  'serveSite',
  () => {
    let directory: string;
    let server: Server;
    let origin: string;

    const get = (path: string): Promise<Response> => fetch(
      `${origin}${path}`,
      { redirect: 'manual' },
    );

    beforeAll(async () => {
      directory = await mkdtemp(join(
        tmpdir(),
        'catode-docs-test-',
      ));
      await mkdir(join(
        directory,
        'start',
      ));
      await writeFile(
        join(
          directory,
          'index.html',
        ),
        'home',
      );
      await writeFile(
        join(
          directory,
          'start/index.html',
        ),
        'start page',
      );
      await writeFile(
        join(
          directory,
          '404.html',
        ),
        'no such page',
      );
      server = createServer(serveSite(directory));
      await new Promise<void>((listening) => {
        server.listen(
          0,
          '127.0.0.1',
          listening,
        );
      });
      origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    });

    afterAll(async () => {
      server.closeAllConnections();
      await new Promise((closed) => {
        server.close(closed);
      });
      await rm(
        directory,
        { recursive: true },
      );
    });

    it(
      'serves a page by its directory',
      async () => {
        expect(await (await get('/')).text()).toBe('home');
        expect(await (await get('/start/')).text()).toBe('start page');
      },
    );

    it(
      'adds the slash that relative links need',
      async () => {
        const response = await get('/start?a=1');
        expect(response.status).toBe(301);
        expect(response.headers.get('location')).toBe('/start/?a=1');
      },
    );

    it(
      'does not redirect to another host',
      async () => {
        const response = await get('//example.com/a');
        expect(response.status).toBe(404);
      },
    );

    it(
      'answers an unknown page with the 404 page',
      async () => {
        const response = await get('/nope/');
        expect(response.status).toBe(404);
        expect(await response.text()).toBe('no such page');
      },
    );
  },
);
