import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type {
  StateSyncPayload,
  WSMessage,
} from '@catode/catode/wire';
import { createBridgeRelay } from './bridgeRelay';
import type { ToNative } from './protocol';

function setup() {
  const posted: ToNative[] = [];
  const relay = createBridgeRelay({
    rendererName: 'lobby',
    post: (message) => {
      posted.push(message);
    },
  });
  return {
    posted,
    relay,
  };
}

const stateSync = (certs: Record<string, { fingerprint: string }> | undefined): WSMessage => ({
  type: 'state_sync',
  payload: { certs } as unknown as StateSyncPayload,
});

describe(
  'createBridgeRelay',
  () => {
    it(
      'answers a capture with the screenshot under the renderer\'s name',
      () => {
        const {
          posted,
          relay,
        } = setup();
        const send = vi.fn();
        relay.onBridgeMessage(
          { type: 'screenshot:capture' },
          send,
        );
        expect(posted).toEqual([{ type: 'capture' }]);
        expect(send).not.toHaveBeenCalled();

        relay.onCaptured('cG5n');
        expect(send).toHaveBeenCalledWith({
          type: 'screenshot',
          payload: {
            renderer: 'lobby',
            png: 'cG5n',
          },
        });
      },
    );

    it(
      'sends one screenshot for one capture',
      () => {
        const { relay } = setup();
        const send = vi.fn();
        relay.onCaptured('cG5n');
        relay.onBridgeMessage(
          { type: 'screenshot:capture' },
          send,
        );
        relay.onCaptured('cG5n');
        relay.onCaptured('cG5n');
        expect(send).toHaveBeenCalledTimes(1);
      },
    );

    it(
      'restarts when the restart is for every renderer or for this one',
      () => {
        const {
          posted,
          relay,
        } = setup();
        relay.onBridgeMessage(
          {
            type: 'restart',
            payload: {},
          },
          vi.fn(),
        );
        relay.onBridgeMessage(
          {
            type: 'restart',
            payload: { renderer: 'lobby' },
          },
          vi.fn(),
        );
        relay.onBridgeMessage(
          {
            type: 'restart',
            payload: { renderer: 'other' },
          },
          vi.fn(),
        );
        expect(posted).toEqual([
          { type: 'restart' },
          { type: 'restart' },
        ]);
      },
    );

    it(
      'passes on the trusted fingerprints when they change',
      () => {
        const {
          posted,
          relay,
        } = setup();
        const certs = {
          b: { fingerprint: 'sha256/Yg==' },
          a: { fingerprint: 'sha256/YQ==' },
        };
        relay.onBridgeMessage(
          stateSync(certs),
          vi.fn(),
        );
        relay.onBridgeMessage(
          stateSync({ ...certs }),
          vi.fn(),
        );
        relay.onBridgeMessage(
          stateSync(undefined),
          vi.fn(),
        );
        expect(posted).toEqual([
          {
            type: 'trusted-certs',
            fingerprints: [
              'sha256/YQ==',
              'sha256/Yg==',
            ],
          },
          {
            type: 'trusted-certs',
            fingerprints: [],
          },
        ]);
      },
    );

    it(
      'leaves the messages the page handles itself alone',
      () => {
        const {
          posted,
          relay,
        } = setup();
        relay.onBridgeMessage(
          {
            type: 'refresh',
            payload: { output: 'main' },
          },
          vi.fn(),
        );
        expect(posted).toEqual([]);
      },
    );
  },
);
