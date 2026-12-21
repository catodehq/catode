import { readFileSync } from 'node:fs';
import {
  describe,
  expect,
  it,
} from 'vitest';

describe(
  'rest-api authorization is decoupled from policy',
  () => {
    const source = readFileSync(
      new URL(
        './restApiPlugin.ts',
        import.meta.url,
      ),
      'utf8',
    );

    it(
      'restApiPlugin does not compare roles (no hasRole / ROLE_RANK)',
      () => {
        expect(source).not.toContain('hasRole');
        expect(source).not.toContain('ROLE_RANK');
      },
    );

    it(
      'restApiPlugin asks the authority for the decision',
      () => {
        expect(source).toContain('authz.authorize');
      },
    );
  },
);
