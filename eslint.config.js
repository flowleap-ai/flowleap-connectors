import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

// The rules the package had in flowleap-backend (ADR 0019 C1 of the backend).
export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'cli/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'off',
      'no-case-declarations': 'off',
    },
  },
  {
    // The package reads no environment: its host does.
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[object.name='process'][property.name='env']",
          message: '@flowleap/connectors reads no environment: pass what you need through ConnectorHost.',
        },
      ],
    },
  },
  {
    ignores: ['dist/', 'node_modules/'],
  }
);
