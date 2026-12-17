//  @ts-check

import { fileURLToPath } from 'node:url'
import { includeIgnoreFile } from '@eslint/compat'
import { tanstackConfig } from '@tanstack/eslint-config'

export default [
  includeIgnoreFile(fileURLToPath(new URL('.gitignore', import.meta.url))),
  ...tanstackConfig,
  {
    rules: {
      'import/no-cycle': 'off',
      'import/order': 'off',
      'sort-imports': 'off',
      '@typescript-eslint/array-type': 'off',
      '@typescript-eslint/require-await': 'off',
      'pnpm/json-enforce-catalog': 'off',
    },
  },
  {
    ignores: [
      // Instructional upstream showcase assets are not part of the application TS project.
      '.agents/skills/shadcn/assets/showcase/**',
      'eslint.config.js',
      'prettier.config.js',
      'src/paraglide/**',
      'project.inlang/.lix/**',
      'project.inlang/cache/**',
    ],
  },
]
