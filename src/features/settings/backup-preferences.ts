import { getLocale } from '@/paraglide/runtime'
import { THEME_STORAGE_KEY, normalizeThemeMode } from '@/lib/theme-policy'
import { applyThemeMode, themeStore } from '@/lib/theme-store'
import {
  INVOICE_LANGUAGE_KEY,
  setInvoiceLanguage,
} from '@/lib/invoice-language'
import type { InvoiceLanguagePreference } from '@/lib/invoice-language'
import { BackupPreferenceFailure } from '@/features/invoicing/backup-contract'
import type {
  BackupPreferenceStore,
  BackupPreferences,
} from '@/features/invoicing/backup-contract'
import { PDF_NOTIFICATION_PREFERENCE_KEY } from '../pwa/notification-preference'
import { AcknowledgmentPersistenceError } from '../release-notes/acknowledgment-persistence'
import type { OpenAcknowledgmentPersistence } from '../release-notes/acknowledgment-persistence'

function parseInvoiceLanguage(value: string | null): InvoiceLanguagePreference {
  return value === 'de' || value === 'en' ? value : 'auto'
}

/** Expected browser storage refusals become preference failures; defects propagate. */
async function preferenceOperation<T>(
  operation: string,
  run: () => Promise<T> | T,
): Promise<T> {
  try {
    return await run()
  } catch (cause) {
    if (
      cause instanceof DOMException ||
      cause instanceof AcknowledgmentPersistenceError
    )
      throw new BackupPreferenceFailure(`Preference ${operation} failed.`, {
        cause,
      })
    throw cause
  }
}

/**
 * The preferences each owner keeps in this browser. The interface language is
 * read from the active locale; switching it is left to the caller.
 */
export function createBrowserBackupPreferences(
  openAcknowledgments: OpenAcknowledgmentPersistence,
): BackupPreferenceStore {
  async function withAcknowledgments<T>(
    run: (persistence: ReturnType<OpenAcknowledgmentPersistence>) => Promise<T>,
  ): Promise<T> {
    const persistence = openAcknowledgments()
    try {
      return await run(persistence)
    } finally {
      await persistence.dispose()
    }
  }

  return {
    load: () =>
      preferenceOperation('read', async () => {
        const storage = window.localStorage
        const preferences: BackupPreferences = {
          invoiceLanguage: parseInvoiceLanguage(
            storage.getItem(INVOICE_LANGUAGE_KEY),
          ),
          interfaceLanguage: getLocale(),
          theme: normalizeThemeMode(storage.getItem(THEME_STORAGE_KEY)),
          pdfNotifications:
            storage.getItem(PDF_NOTIFICATION_PREFERENCE_KEY) === 'enabled',
          acknowledgedReleaseNotes: await withAcknowledgments((persistence) =>
            persistence.load(),
          ),
        }
        return preferences
      }),
    save: (preferences) =>
      preferenceOperation('write', async () => {
        setInvoiceLanguage(preferences.invoiceLanguage)
        window.localStorage.setItem(THEME_STORAGE_KEY, preferences.theme)
        themeStore.setMode(preferences.theme)
        applyThemeMode(preferences.theme)
        await withAcknowledgments((persistence) =>
          persistence.acknowledge(preferences.acknowledgedReleaseNotes),
        )
      }),
  }
}
