import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: ['node_modules/**', 'coverage/**', 'example/**'],
  },

  js.configs.recommended,

  {
    // Code source de la librairie (navigateur)
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
      },
    },
    rules: {
      // La librairie utilise `obj.hasOwnProperty(...)` de manière intensive et assumée.
      'no-prototype-builtins': 'off',
      // Déclarations (let/const) dans des `case` sans accolades : style existant du moteur.
      'no-case-declarations': 'off',
      // Variables/arguments inutilisés tolérés s'ils sont préfixés par `_`.
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },

  {
    // Tests + fichiers de configuration (Node + jsdom)
    files: ['tests/**/*.js', '*.config.js', '*.config.mjs'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
  },
];
