import eslint from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const reactHooksRecommended = reactHooks.configs.flat.recommended;

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      '**/.tsbuild/**',
    ],
  },
  eslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },
  {
    files: ['web/**/*.{ts,tsx}'],
    plugins: reactHooksRecommended.plugins,
    rules: reactHooksRecommended.rules,
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    files: ['api/**/*.ts', 'e2e/**/*.ts', 'playwright.config.ts', 'web/vite.config.ts'],
    languageOptions: {
      globals: globals.node,
    },
  },
  // Source files stay under 300 lines (20-code-style.mdc).
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      'max-lines': ['error', { max: 300 }],
    },
  },
  // Tests are exempt from the line limit.
  {
    files: ['**/*.test.{ts,tsx}', 'e2e/**/*.ts'],
    rules: {
      'max-lines': 'off',
    },
  },
);
