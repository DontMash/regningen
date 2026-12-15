import { createBusinessProfileScenario } from '../../scenarios/business-profile'
import type { BusinessProfileScenarioInput } from '../../scenarios/business-profile'
import { BUSINESS_PROFILE_STORAGE_KEY } from '@/features/invoicing/business-profile-repository'

// Compatibility for suites not yet migrated to fresh scenario factories.
export const completeBusinessProfile = createBusinessProfileScenario()

export const SCENARIO_PROFILE_VERSION_ID = 'scenario-profile-version'

/** Installs the profile as the current Business Profile Version. */
export function saveBusinessProfile(profile: BusinessProfileScenarioInput) {
  window.localStorage.setItem(
    BUSINESS_PROFILE_STORAGE_KEY,
    JSON.stringify({
      format: 'regningen-business-profile',
      version: 1,
      profileVersions: [
        {
          id: SCENARIO_PROFILE_VERSION_ID,
          createdAt: '2026-01-01T00:00:00.000Z',
          profile,
        },
      ],
      currentVersionId: SCENARIO_PROFILE_VERSION_ID,
    }),
  )
}

/** Reduces a loaded Business Profile Version to the saved form values tests compare. */
export function profileDraftOf(current: { profile: unknown } | null) {
  return current?.profile ?? null
}
