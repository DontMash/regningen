import type { BusinessValidation } from './validation-contract'
import { encodeBusinessProfileBackup } from './business-profile-backup'
import * as m from '@/paraglide/messages'
import { ProfileFailure } from './profile-contract'
import type {
  BusinessProfileStore,
  ProfileOperations,
} from './profile-contract'

export function createProfileOperations(
  validation: BusinessValidation,
  store: BusinessProfileStore,
): ProfileOperations {
  return {
    fieldLimits: validation.profileFieldLimits,
    validate: validation.validateBusinessProfile,
    readiness(input, unavailable = false) {
      if (unavailable) return { ready: false, reason: 'unavailable' }
      if (!input) return { ready: false, reason: 'missing' }
      const result = validation.validateBusinessProfile(input)
      return result.valid
        ? { ready: true, profile: result.data }
        : { ready: false, reason: 'incomplete' }
    },
    async save(input) {
      const result = validation.validateBusinessProfile(input)
      if (!result.valid) return result
      return { valid: true, version: await store.save(result.data) }
    },
    load: () => store.loadCurrent(),
    delete: () => store.deleteCurrent(),
    async export() {
      const current = await store.loadCurrent()
      if (current === null)
        throw new ProfileFailure('missing', m.profile_backup_missing())
      return encodeBusinessProfileBackup(current.profile)
    },
    loadProfileVersion: (id) => store.loadVersion(id),
  }
}
