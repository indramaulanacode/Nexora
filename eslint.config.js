import globals from 'globals';
import tseslint from 'typescript-eslint';

const tsFiles = ['**/*.ts', '**/*.mts'];
const jsFiles = ['**/*.js', '**/*.mjs'];

// Type-aware linting uses the root program (packages, tests and scripts against package
// *sources*), so linting never depends on a prior build and plain JavaScript helper
// scripts are not pushed into the TypeScript program.
const typeChecked = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: tsFiles,
  languageOptions: {
    ...config.languageOptions,
    parserOptions: {
      project: ['./tsconfig.json'],
      tsconfigRootDir: import.meta.dirname
    },
    globals: globals.node
  }
}));

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/coverage/**', '**/node_modules/**', '.nexora-data/**', 'apps/**']
  },
  ...typeChecked,
  {
    files: tsFiles,
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
      ],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'object-shorthand': 'error',
      'prefer-const': 'error'
    }
  },
  {
    files: ['packages/auth/src/sqlite-repository.ts', 'tests/unit/auth-*.test.ts'],
    rules: {
      // node:sqlite is synchronous. These methods are async only to satisfy the
      // Promise-based repository interfaces the auth service is written against.
      '@typescript-eslint/require-await': 'off'
    }
  },
  {
    files: ['scripts/**/*.ts'],
    rules: {
      // The smoke run is a console report; printing progress is its whole purpose.
      'no-console': 'off'
    }
  },
  {
    files: jsFiles,
    extends: [tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
      parserOptions: { ecmaVersion: 2024, sourceType: 'module' }
    },
    rules: {
      // Infrastructure and smoke scripts report progress on the console by design.
      'no-console': 'off'
    }
  }
);
