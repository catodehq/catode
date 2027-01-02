import stylistic from '@stylistic/eslint-plugin';
import importX from 'eslint-plugin-import-x';
import tseslint from 'typescript-eslint';
import { customPlugin } from './eslint/custom/index.js';

const stylisticBase = stylistic.configs.customize({
  indent: 2,
  quotes: 'single',
  semi: true,
  jsx: true,
  arrowParens: true,
  braceStyle: '1tbs',
  commaDangle: 'always-multiline',
  quoteProps: 'as-needed',
});

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/*.tsbuildinfo',
      '**/.astro/**',
      '**/.wrangler/**',
      // Kotlin, and a build directory with a copy of the renderer page.
      'packages/renderer-android/**',
    ],
  },
  ...tseslint.configs.recommended,
  stylisticBase,
  {
    plugins: {
      'import-x': importX,
      '@stylistic': stylistic,
      custom: customPlugin,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/consistent-type-definitions': [
        'error',
        'type',
      ],
      '@typescript-eslint/no-empty-object-type': [
        'error',
        { allowInterfaces: 'with-single-extends' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { fixStyle: 'separate-type-imports' },
      ],
      'import-x/consistent-type-specifier-style': [
        'error',
        'prefer-top-level',
      ],
      'import-x/order': [
        'error',
        {
          groups: [
            'builtin',
            'external',
            'internal',
            'parent',
            'sibling',
            'index',
          ],
          pathGroups: [
            {
              pattern: '@/**',
              group: 'internal',
              position: 'before',
            },
            {
              pattern: '@catode/**',
              group: 'internal',
            },
          ],
          pathGroupsExcludedImportTypes: ['builtin'],
          'newlines-between': 'never',
          alphabetize: {
            order: 'asc',
            caseInsensitive: true,
          },
        },
      ],
      'custom/no-parent-relative-imports': 'error',
      curly: [
        'error',
        'all',
      ],

      '@stylistic/object-curly-newline': [
        'error',
        {
          ObjectExpression: {
            multiline: true,
            minProperties: 2,
            consistent: true,
          },
          ObjectPattern: {
            multiline: true,
            minProperties: 2,
            consistent: true,
          },
          ImportDeclaration: {
            multiline: true,
            minProperties: 2,
            consistent: true,
          },
          ExportDeclaration: {
            multiline: true,
            minProperties: 2,
            consistent: true,
          },
        },
      ],
      '@stylistic/object-property-newline': [
        'error',
        { allowAllPropertiesOnSameLine: false },
      ],
      '@stylistic/array-bracket-newline': [
        'error',
        {
          multiline: true,
          minItems: 2,
        },
      ],
      '@stylistic/array-element-newline': [
        'error',
        {
          multiline: true,
          minItems: 2,
        },
      ],
      '@stylistic/function-paren-newline': [
        'error',
        { minItems: 2 },
      ],
      '@stylistic/function-call-argument-newline': [
        'error',
        'always',
      ],
      '@stylistic/jsx-first-prop-new-line': [
        'error',
        'multiprop',
      ],
      '@stylistic/jsx-max-props-per-line': [
        'error',
        {
          maximum: 1,
          when: 'always',
        },
      ],
      '@stylistic/jsx-closing-bracket-location': [
        'error',
        'line-aligned',
      ],

      'custom/specifier-newline': 'error',
    },
  },
  {
    // Plugins must consume shared third-party deps through the framework, not
    // import them directly — so external plugin packages depend only on
    // `@catode/catode` and never duplicate zod / fastify / yargs (which would
    // mean multiple copies + broken `ZodType` / Fastify-plugin type identity).
    // Instances are injected (httpRoutes gets `app`, tool builders get yargs);
    // only `z` (value) and the types need the framework surface.
    files: ['packages/catode/src/plugins/**/*.ts'],
    // A plugin's page is browser code with its own bundle: it shares no module with the service.
    ignores: [
      'packages/catode/src/plugins/**/*.test.ts',
      'packages/catode/src/plugins/*/page/**',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'zod',
              message: 'Import `z` and Zod types from \'@/core/zod\' (re-exported by @catode/catode), not \'zod\'. The one exception is configSchema.ts — see its lint override.',
            },
            {
              name: 'fastify',
              message: 'Don\'t import fastify. Route-contributing plugins type `app` as `HttpServer` from \'@/core/http\'; the server instance is injected via Plugin.httpRoutes.',
            },
            {
              name: 'fastify-type-provider-zod',
              message: 'Not needed — `HttpServer` from \'@/core/http\' is already Zod-typed.',
            },
            {
              name: 'yargs',
              message: 'Import `Argv` / `Arguments` from \'@/cli\' (re-exported by @catode/catode), not \'yargs\'.',
            },
          ],
          patterns: [
            {
              group: ['@fastify/*'],
              message: 'Fastify ecosystem plugins belong only in the HTTP-server-owning plugins (rest-api, dev-http, renderer-bridge).',
            },
          ],
        },
      ],
    },
  },
  {
    // configSchema.ts and the core config's schema must import the literal 'zod',
    // and a shared schema by its relative path — the build-time config schema
    // generator strips types via Node and can't resolve '@/...' aliases.
    files: [
      'packages/catode/src/plugins/**/configSchema.ts',
      'packages/catode/src/core/config/types.ts',
    ],
    rules: {
      'no-restricted-imports': 'off',
      'custom/no-parent-relative-imports': 'off',
    },
  },
  {
    // The HTTP-server-owning plugins legitimately instantiate Fastify — they
    // ARE the transport layer. They still route zod / yargs through the
    // framework like every other plugin.
    files: [
      'packages/catode/src/plugins/rest-api/runtime.ts',
      'packages/catode/src/plugins/dev-http/runtime.ts',
      'packages/catode/src/plugins/renderer-bridge/runtime.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'zod',
              message: 'Import `z` from \'@/core/zod\'.',
            },
            {
              name: 'yargs',
              message: 'Import yargs types from \'@/cli\'.',
            },
          ],
        },
      ],
    },
  },
);
