import { createBusinessProfileScenario } from '../../scenarios/business-profile'
import type { BusinessProfileScenarioInput } from '../../scenarios/business-profile'
import { anotherTab } from './database'

// Compatibility for suites not yet migrated to fresh scenario factories.
export const completeBusinessProfile = createBusinessProfileScenario()

/** Installs the profile as the current Business Profile Version; resolves with its id. */
export async function saveBusinessProfile(
  profile: BusinessProfileScenarioInput,
): Promise<string> {
  // Saved as another tab would: a page rendered already hears of it.
  return (await anotherTab.saveProfile(profile)).id
}

/** The saved form values of the current Business Profile, or null. */
export async function savedBusinessProfile() {
  return (await anotherTab.loadCurrentProfile())?.profile ?? null
}

/** Reduces a loaded Business Profile Version to the saved form values tests compare. */
export function profileDraftOf(current: { profile: unknown } | null) {
  return current?.profile ?? null
}
