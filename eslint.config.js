import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import pluginVue from 'eslint-plugin-vue'
import vueParser from 'vue-eslint-parser'
import jsdoc from 'eslint-plugin-jsdoc'
import prettier from 'eslint-config-prettier'

// Flat config for ESLint v9+. See: https://eslint.org/docs/latest/use/configure/configuration-files
export default [
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'node_modules/**',
      'playwright-report/**',
      'test-results/**',
      'src/auto-imports.d.ts',
      'src/components.d.ts',
      'src/typed-router.d.ts',
      '**/*.tsbuildinfo'
    ]
  },

  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/recommended'],

  {
    files: ['**/*.{ts,tsx,vue}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.es2024
      },
      parser: vueParser,
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: ['.vue']
      }
    },
    rules: {
      // Domain rules consistent with AGENTS.md
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
      ],

      // SFC conventions
      'vue/multi-word-component-names': 'off',
      'vue/component-name-in-template-casing': [
        'error',
        'PascalCase',
        { registeredComponentsOnly: false }
      ],
      'vue/define-macros-order': [
        'error',
        { order: ['defineProps', 'defineEmits', 'defineSlots'] }
      ],
      'vue/no-v-html': 'warn',
      'vue/block-lang': ['error', { script: { lang: 'ts' } }]
    }
  },

  {
    files: ['src/**/*.{ts,tsx,vue}'],
    ignores: ['src/core/api/generated/**'],
    plugins: {
      jsdoc
    },
    rules: {
      'jsdoc/check-alignment': 'warn',
      'jsdoc/check-param-names': 'warn',
      'jsdoc/check-tag-names': 'warn',
      'jsdoc/no-types': 'warn',
      'jsdoc/require-hyphen-before-param-description': 'off',
      'jsdoc/require-param-description': 'warn'
    }
  },

  {
    files: [
      'mock/**/*.{js,ts}',
      'scripts/**/*.{js,mjs,ts}',
      'vite.config.*',
      'vitest.config.*',
      'playwright.config.*'
    ],
    languageOptions: {
      globals: { ...globals.node }
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off'
    }
  },

  prettier
]
