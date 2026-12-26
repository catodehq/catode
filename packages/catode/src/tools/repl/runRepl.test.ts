import {
  describe,
  expect,
  it,
} from 'vitest';
import type { ReplApi } from './runRepl';
import { processReplLine } from './runRepl';

const noopApi: ReplApi = {
  dispatch: async () => ({ ok: true }),
  list: async () => [],
};

describe(
  'processReplLine',
  () => {
    it(
      'returns empty output for blank input',
      async () => {
        expect(await processReplLine(
          '   ',
          noopApi,
        )).toEqual({ output: '' });
      },
    );

    it(
      'lists registered commands on `help`',
      async () => {
        const api: ReplApi = {
          ...noopApi,
          list: async () => [
            {
              name: 'demo:run',
              description: 'Run the demo',
            },
            { name: 'counter:reset' },
          ],
        };
        const result = await processReplLine(
          'help',
          api,
        );
        expect(result.output).toContain('demo:run — Run the demo');
        expect(result.output).toContain('counter:reset');
      },
    );

    it(
      'lists on `?` shorthand',
      async () => {
        const api: ReplApi = {
          ...noopApi,
          list: async () => [{ name: 'demo:run' }],
        };
        expect((await processReplLine(
          '?',
          api,
        )).output).toContain('demo:run');
      },
    );

    it(
      'dispatches a command with no args as empty-object body',
      async () => {
        const dispatched: Record<string, unknown>[] = [];
        const api: ReplApi = {
          ...noopApi,
          dispatch: async (body) => {
            dispatched.push(body);
            return { ok: true };
          },
        };
        const result = await processReplLine(
          'demo:run',
          api,
        );
        expect(result).toEqual({ output: 'ok' });
        expect(dispatched).toEqual([{ 'demo:run': {} }]);
      },
    );

    it(
      'prints the result under `ok` when the command returned one',
      async () => {
        const api: ReplApi = {
          ...noopApi,
          dispatch: async () => ({
            ok: true,
            result: { id: 'drill' },
          }),
        };
        expect(await processReplLine(
          'notifications:show {"id":"drill"}',
          api,
        )).toEqual({ output: 'ok\n{\n  "id": "drill"\n}' });
      },
    );

    it(
      'prints a result that is not an object, `null` and `false` included',
      async () => {
        const outputOf = async (result: unknown): Promise<string> => (await processReplLine(
          'demo:run',
          {
            ...noopApi,
            dispatch: async () => ({
              ok: true,
              result,
            }),
          },
        )).output;
        expect(await outputOf(3)).toBe('ok\n3');
        expect(await outputOf(null)).toBe('ok\nnull');
        expect(await outputOf(false)).toBe('ok\nfalse');
        expect(await outputOf(undefined)).toBe('ok');
      },
    );

    it(
      'dispatches a command with JSON args',
      async () => {
        const dispatched: Record<string, unknown>[] = [];
        const api: ReplApi = {
          ...noopApi,
          dispatch: async (body) => {
            dispatched.push(body);
            return { ok: true };
          },
        };
        await processReplLine(
          'demo:bump {"by":5}',
          api,
        );
        expect(dispatched).toEqual([{ 'demo:bump': { by: 5 } }]);
      },
    );

    it(
      'reports JSON parse errors without dispatching',
      async () => {
        let called = false;
        const api: ReplApi = {
          ...noopApi,
          dispatch: async () => {
            called = true;
            return { ok: true };
          },
        };
        const result = await processReplLine(
          'demo:bump {not json',
          api,
        );
        expect(result.output).toMatch(/args must be valid JSON/);
        expect(called).toBe(false);
      },
    );

    it(
      'rejects non-object JSON args',
      async () => {
        const result = await processReplLine(
          'demo:bump [1,2,3]',
          noopApi,
        );
        expect(result.output).toMatch(/args must be a JSON object/);
      },
    );

    it(
      'surfaces server-side errors from dispatch',
      async () => {
        const api: ReplApi = {
          ...noopApi,
          dispatch: async () => ({
            ok: false,
            error: 'Unknown command: \'nope\'',
          }),
        };
        const result = await processReplLine(
          'nope',
          api,
        );
        expect(result.output).toBe('error: Unknown command: \'nope\'');
      },
    );

    it(
      'surfaces network errors from dispatch',
      async () => {
        const api: ReplApi = {
          ...noopApi,
          dispatch: async () => ({
            ok: false,
            error: 'fetch failed',
          }),
        };
        const result = await processReplLine(
          'demo:run',
          api,
        );
        expect(result.output).toBe('error: fetch failed');
      },
    );
  },
);
