import { expect, it } from 'vitest'
import { locales, sourceLocale } from '@/i18n/config'
import {
  baseLocale,
  cookieName,
  locales as runtimeLocales,
} from '@/paraglide/runtime'
import { APP_ENTRY_SCRIPT } from './app-entry'

// The entry document is written before any generated code can be imported.
it('chooses between the same languages as the rest of the application', () => {
  expect(locales).toEqual(runtimeLocales)
  expect(sourceLocale).toBe(baseLocale)
  expect(APP_ENTRY_SCRIPT).toContain(`"${cookieName}="`)
})
