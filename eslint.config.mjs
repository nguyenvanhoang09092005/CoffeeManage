import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/coverage/**',
      '.agent/**',
      '.github/modernize/**',
      '.lighthouseci/**',
      'graphify-out/**',
      'tmp/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXAttribute[name.name="dangerouslySetInnerHTML"]',
          message: 'dangerouslySetInnerHTML is forbidden (XSS/CSP policy).',
        },
        {
          selector: 'Property[key.name="dangerouslySetInnerHTML"]',
          message: 'dangerouslySetInnerHTML is forbidden (XSS/CSP policy).',
        },
        {
          selector: 'Property[key.value="dangerouslySetInnerHTML"]',
          message: 'dangerouslySetInnerHTML is forbidden (XSS/CSP policy).',
        },
      ],
    },
  },
  {
    files: ['apps/api/**/*.ts', 'scripts/**/*.mjs', 'tests/e2e-live/**/*.mjs', '*.cjs'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    rules: {
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs', 'tests/e2e-live/**/*.mjs'],
    rules: {
      'no-console': 'off',
    },
  },
);
