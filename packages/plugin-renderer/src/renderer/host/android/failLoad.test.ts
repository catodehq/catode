import {
  describe,
  expect,
  it,
} from 'vitest';
import { failLoadDetails } from './failLoad';

describe(
  'failLoadDetails',
  () => {
    it.each([
      'net::ERR_CONNECTION_REFUSED',
      'ERR_CONNECTION_REFUSED',
      'CONNECTION_REFUSED',
      ' net::ERR_CONNECTION_REFUSED ',
    ])(
      'finds the code for %j',
      (description) => {
        expect(failLoadDetails(description)).toEqual({
          errorCode: -102,
          errorDescription: 'CONNECTION_REFUSED',
        });
      },
    );

    it(
      'knows an aborted load, which the renderer does not take for a failure',
      () => {
        expect(failLoadDetails('net::ERR_ABORTED').errorCode).toBe(-3);
      },
    );

    it(
      'is a plain failure for a name Chromium does not have',
      () => {
        expect(failLoadDetails('something else')).toEqual({
          errorCode: -2,
          errorDescription: 'FAILED',
        });
      },
    );
  },
);
