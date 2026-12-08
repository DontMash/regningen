import { z } from '@/lib/validation'
import { ProfileFailure } from './profile-contract'
import * as m from '@/paraglide/messages'
import type { BusinessProfileDraft } from './validation-contract'
import {
  getApplicationResetGeneration,
  INITIAL_APPLICATION_RESET_GENERATION,
} from '@/lib/application-reset-generation'

export const BUSINESS_PROFILE_STORAGE_KEY = 'regningen.business-profile'
const BACKUP_FORMAT = 'regningen-business-profile'
const BACKUP_VERSION = 1

export class InvalidBusinessProfileBackupError extends ProfileFailure {
  constructor(message: string, options?: ErrorOptions) {
    super('representation', message, options)
  }
}

function browserStorage<T>(operation: () => T): T {
  try {
    return operation()
  } catch (cause) {
    if (cause instanceof DOMException) {
      throw new ProfileFailure('storage', cause.message, { cause })
    }
    throw cause
  }
}

export type BusinessProfileStorage = Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem'
>

/** Structural decoding accepts incomplete editable profiles, not business validity. */
const businessProfileDraftSchema = z
  .object({
    businessName: z.string(),
    serviceDescription: z.string(),
    ownerName: z.string(),
    street: z.string(),
    postalCode: z.string(),
    town: z.string(),
    phone: z.string(),
    mobile: z.string(),
    iban: z.string(),
    vatId: z.string(),
    taxNumber: z.string(),
  })
  .strict()

const backupSchema = z
  .object({
    format: z.literal(BACKUP_FORMAT),
    version: z.literal(BACKUP_VERSION),
    profile: businessProfileDraftSchema,
  })
  .strict()

export type ProfileVersion = {
  id: string
  createdAt: string
  profile: BusinessProfileDraft
}

const profileVersionSchema = z
  .object({
    id: z.string(),
    createdAt: z.string(),
    profile: businessProfileDraftSchema,
  })
  .strict()

const storedProfileSchema = backupSchema.extend({
  resetGeneration: z.string().optional(),
  profileVersions: z.array(profileVersionSchema).optional(),
  currentProfileVersionId: z.string().optional(),
})

function createBackup(profile: BusinessProfileDraft) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    profile,
  } as const
}

function readBackup(text: string, stored = false) {
  let decoded: unknown

  try {
    decoded = JSON.parse(text)
  } catch (cause) {
    throw new InvalidBusinessProfileBackupError(
      m.profile_backup_invalid_json(),
      { cause },
    )
  }

  const result = (stored ? storedProfileSchema : backupSchema).safeParse(
    decoded,
  )
  if (!result.success) {
    throw new InvalidBusinessProfileBackupError(
      m.profile_backup_invalid_format(),
      { cause: result.error },
    )
  }

  return result.data
}

export function parseBusinessProfileBackup(text: string): BusinessProfileDraft {
  return readBackup(text).profile
}

export function createBusinessProfileRepository(
  storage: BusinessProfileStorage,
  getGeneration: () => string = getApplicationResetGeneration,
) {
  function loadStored(): z.infer<typeof storedProfileSchema> | null {
    const text = browserStorage(() =>
      storage.getItem(BUSINESS_PROFILE_STORAGE_KEY),
    )
    if (text === null) return null
    return readBackup(text, true)
  }

  function currentGeneration(): string {
    return getGeneration()
  }

  function loadProfile(): BusinessProfileDraft | null {
    const envelope = loadStored()
    if (envelope === null) return null
    const generation =
      envelope.resetGeneration ?? INITIAL_APPLICATION_RESET_GENERATION
    return generation === currentGeneration() ? envelope.profile : null
  }

  return {
    async loadProfile(): Promise<BusinessProfileDraft | null> {
      return loadProfile()
    },

    async saveProfile(
      profile: BusinessProfileDraft,
      generation = getGeneration(),
    ): Promise<void> {
      const normalized = businessProfileDraftSchema.parse(profile)
      if (generation !== currentGeneration())
        throw new ProfileFailure('reset', m.profile_reset_before_save())
      // Append-only version history; a stale stored envelope starts a fresh history.
      const stored = loadStored()
      const previousVersions =
        stored !== null &&
        (stored.resetGeneration ?? INITIAL_APPLICATION_RESET_GENERATION) ===
          generation
          ? (stored.profileVersions ?? [])
          : []
      const version: ProfileVersion = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        profile: normalized,
      }
      browserStorage(() =>
        storage.setItem(
          BUSINESS_PROFILE_STORAGE_KEY,
          JSON.stringify({
            ...createBackup(normalized),
            resetGeneration: generation,
            profileVersions: [...previousVersions, version],
            currentProfileVersionId: version.id,
          }),
        ),
      )
      if (generation !== currentGeneration())
        throw new ProfileFailure('reset', m.profile_reset_during_save())
    },

    async exportProfile(): Promise<string> {
      const profile = loadProfile()
      if (profile === null) {
        throw new ProfileFailure('missing', m.profile_backup_missing())
      }
      return JSON.stringify(createBackup(profile), null, 2)
    },

    async deleteProfile(generation = getGeneration()): Promise<void> {
      if (generation !== currentGeneration())
        throw new ProfileFailure('reset', m.profile_reset_before_delete())
      browserStorage(() => storage.removeItem(BUSINESS_PROFILE_STORAGE_KEY))
    },

    /** A stored profile version of the current generation, or null when missing or stale. */
    async loadProfileVersion(id: string): Promise<BusinessProfileDraft | null> {
      const envelope = loadStored()
      if (
        envelope === null ||
        (envelope.resetGeneration ?? INITIAL_APPLICATION_RESET_GENERATION) !==
          currentGeneration()
      )
        return null
      return (
        envelope.profileVersions?.find((version) => version.id === id)
          ?.profile ?? null
      )
    },

    async currentProfileVersionId(): Promise<string | null> {
      const envelope = loadStored()
      if (
        envelope === null ||
        (envelope.resetGeneration ?? INITIAL_APPLICATION_RESET_GENERATION) !==
          currentGeneration()
      )
        return null
      return envelope.currentProfileVersionId ?? null
    },
  }
}

export function createBrowserBusinessProfileRepository() {
  if (typeof window === 'undefined') {
    throw new ProfileFailure('storage', m.profile_browser_only())
  }

  return createBusinessProfileRepository(
    browserStorage(() => window.localStorage),
  )
}
