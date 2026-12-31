import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'

export default [
  // On its own, so it ignores the build output everywhere. Inside the block
  // below it would only apply to that block, and the bundles got linted.
  { ignores: ['dist'] },
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    settings: { react: { version: '18.3' } },
    plugins: {
      react,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...js.configs.recommended.rules,
      ...react.configs.recommended.rules,
      ...react.configs['jsx-runtime'].rules,
      ...reactHooks.configs.recommended.rules,
      'react/jsx-no-target-blank': 'off',
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  // Build tool config runs in Node, not in the browser
  {
    files: ['vite.config.js', 'postcss.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['tailwind.config.js'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
  },
  // The service worker runs in its own global scope
  {
    files: ['public/sw.js'],
    languageOptions: { globals: globals.serviceworker },
  },
]
