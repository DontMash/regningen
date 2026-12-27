/** Supported feature composition: consumers receive operations, never concrete repositories. */
import { parseBusinessProfileBackup } from './business-profile-backup'
import { database, subscribeToChanges } from './database/client'
import { createBusinessProfileStore } from './database-stores'
import { downloadProfileBackup } from './profile-backup-download'
import { ProfileFailure } from './profile-contract'
import { createProfileOperations } from './profile-domain'
import { businessValidation } from './validation-composition'
import { createProfileQueryHooks } from './profile-query-state'
import { createProfileEditorHook } from './profile-editor-state'
import type { ProfileBackup } from './profile-contract'
import * as m from '@/paraglide/messages'

const backup: ProfileBackup = {
  read: async (file) => {
    let contents: string
    try {
      contents = await file.text()
    } catch (cause) {
      if (cause instanceof DOMException)
        throw new ProfileFailure('backup', m.profile_backup_import_failed(), {
          cause,
        })
      throw cause
    }
    return parseBusinessProfileBackup(contents)
  },
  download(contents) {
    downloadProfileBackup(contents, m.profile_backup_filename())
  },
}
const operations = createProfileOperations(
  businessValidation,
  createBusinessProfileStore(database),
)
const hooks = createProfileQueryHooks(operations, (listener) =>
  subscribeToChanges('business-profile', listener),
)
export const {
  useBusinessProfile,
  useBusinessProfileVersion,
  useSaveBusinessProfile,
  useDeleteBusinessProfile,
  useProfileStorageSync,
} = hooks
export const useProfileEditor = createProfileEditorHook(
  operations,
  backup,
  hooks,
)
export { BUSINESS_PROFILE_QUERY_KEY } from './profile-query-state'

/** Profile history for rendering archived Invoice Versions. */
export const profileHistory = {
  loadVersion: (id: string) => operations.loadProfileVersion(id),
  loadCurrent: async () => (await operations.load())?.profile ?? null,
}
