import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type {
  SurfaceState,
  ToNative,
} from './protocol';
import {
  createSurfaces,
  insertCssCode,
} from './surfaces';

const STATE: SurfaceState = {
  url: 'https://example.com/',
  frame: {
    x: 0,
    y: 0,
    width: 100,
    height: 100,
  },
  order: [
    1,
    0,
    0,
  ],
  hidden: false,
};

function setup() {
  const posted: ToNative[] = [];
  const surfaces = createSurfaces((message) => {
    posted.push(message);
  });
  return {
    posted,
    surfaces,
  };
}

describe(
  'createSurfaces',
  () => {
    it(
      'sets a surface under an id of its own',
      () => {
        const {
          posted,
          surfaces,
        } = setup();
        surfaces.open(() => {}).set(STATE);
        surfaces.open(() => {}).set(STATE);
        expect(posted).toEqual([
          {
            type: 'surface:set',
            id: 1,
            ...STATE,
          },
          {
            type: 'surface:set',
            id: 2,
            ...STATE,
          },
        ]);
      },
    );

    it(
      'does not send a state again that has not changed',
      () => {
        const {
          posted,
          surfaces,
        } = setup();
        const surface = surfaces.open(() => {});
        surface.set(STATE);
        surface.set({ ...STATE });
        surface.set({
          ...STATE,
          hidden: true,
        });
        expect(posted.map((message) => message.type === 'surface:set' && message.hidden)).toEqual([
          false,
          true,
        ]);
      },
    );

    it(
      'runs code, inserts CSS as code and reloads',
      () => {
        const {
          posted,
          surfaces,
        } = setup();
        const surface = surfaces.open(() => {});
        surface.set(STATE);
        surface.execute('run()');
        surface.insertCSS('body { color: red; }');
        surface.reload();
        expect(posted.slice(1)).toEqual([
          {
            type: 'surface:execute',
            id: 1,
            code: 'run()',
          },
          {
            type: 'surface:execute',
            id: 1,
            code: insertCssCode('body { color: red; }'),
          },
          {
            type: 'surface:reload',
            id: 1,
          },
        ]);
      },
    );

    it(
      'asks nothing of a surface the app has not been told of',
      () => {
        const {
          posted,
          surfaces,
        } = setup();
        const surface = surfaces.open(() => {});
        surface.execute('run()');
        surface.reload();
        surface.close();
        expect(posted).toEqual([]);
      },
    );

    it(
      'removes a surface once and asks nothing of it after',
      () => {
        const {
          posted,
          surfaces,
        } = setup();
        const surface = surfaces.open(() => {});
        surface.set(STATE);
        surface.close();
        surface.close();
        surface.set(STATE);
        surface.execute('run()');
        expect(posted.slice(1)).toEqual([
          {
            type: 'surface:remove',
            id: 1,
          },
        ]);
      },
    );

    it(
      'hands an event to the surface it is for, without the envelope',
      () => {
        const { surfaces } = setup();
        const first = vi.fn();
        const second = vi.fn();
        surfaces.open(first);
        surfaces.open(second);
        surfaces.dispatch({
          type: 'surface:event',
          id: 2,
          event: 'did-fail-load',
          errorDescription: 'net::ERR_CONNECTION_REFUSED',
          isMainFrame: true,
        });
        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledWith({
          event: 'did-fail-load',
          errorDescription: 'net::ERR_CONNECTION_REFUSED',
          isMainFrame: true,
        });
      },
    );

    it(
      'drops an event for a closed surface',
      () => {
        const { surfaces } = setup();
        const onEvent = vi.fn();
        surfaces.open(onEvent).close();
        surfaces.dispatch({
          type: 'surface:event',
          id: 1,
          event: 'dom-ready',
        });
        expect(onEvent).not.toHaveBeenCalled();
      },
    );
  },
);

describe(
  'insertCssCode',
  () => {
    it(
      'keeps the CSS as one string whatever is in it',
      () => {
        const css = 'a::after { content: "`${x}`\\n</style>"; }';
        const code = insertCssCode(css);
        expect(code).toContain(JSON.stringify(css));
        // Parses as a script.
        expect(() => new Function(code)).not.toThrow();
      },
    );
  },
);
