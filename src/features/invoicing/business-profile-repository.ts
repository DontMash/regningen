import { z } from '@/lib/validation'
import { ProfileFailure } from './profile-contract'
import type { BusinessProfileVersion } from './profile-contract'
import * as m from '@/paraglide/messages'
import type { BusinessProfileDraft } from './validation-contract'
import {
  getApplicationResetGeneration,
  INITIAL_APPLICATION_RESET_GENERATION,
} from '@/lib/application-reset-generation'

export const BUSINESS_PROFILE_STORAGE_KEY = 'regningen.business-profile'
export const BACKUP_FORMAT = 'regningen-business-profile'
export const BACKUP_VERSION = 1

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

export const businessProfileBackupSchema = z
  .object({
    format: z.literal(BACKUP_FORMAT),
    version: z.literal(BACKUP_VERSION),
    profile: businessProfileDraftSchema,
  })
  .strict()

/** Structural decoding of one Business Profile Version, shared with the Backups. */
export const profileVersionSchema = z
  .object({
    id: z.string(),
    createdAt: z.string(),
    profile: businessProfileDraftSchema,
  })
  .strict()

/** The current profile is one of the stored versions; deletion clears only the pointer. */
const storedProfileSchema = z
  .object({
    format: z.literal(BACKUP_FORMAT),
    version: z.literal(BACKUP_VERSION),
    resetGeneration: z.string().optional(),
    profileVersions: z.array(profileVersionSchema),
    currentVersionId: z.string().optional(),
  })
  .strict()
  .refine(
    (envelope) =>
      envelope.currentVersionId === undefined ||
      envelope.profileVersions.some(
        (version) => version.id === envelope.currentVersionId,
      ),
  )

type StoredProfile = z.infer<typeof storedProfileSchema>

export function createBusinessProfileBackup(profile: BusinessProfileDraft) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    profile,
  } as const
}

function decode<T>(text: string, schema: z.ZodType<T>): T {
  let decoded: unknown

  try {
    decoded = JSON.parse(text)
  } catch (cause) {
    throw new InvalidBusinessProfileBackupError(
      m.profile_backup_invalid_json(),
      { cause },
    )
  }

  const result = schema.safeParse(decoded)
  if (!result.success) {
    throw new InvalidBusinessProfileBackupError(
      m.profile_backup_invalid_format(),
      { cause: result.error },
    )
  }

  return result.data
}

export function parseBusinessProfileBackup(text: string): BusinessProfileDraft {
  return decode(text, businessProfileBackupSchema).profile
}

export function createBusinessProfileRepository(
  storage: BusinessProfileStorage,
  getGeneration: () => string = getApplicationResetGeneration,
) {
  /** Only an envelope of the current reset generation counts; older ones read as empty. */
  function loadStored(generation = getGeneration()): StoredProfile | null {
    const text = browserStorage(() =>
      storage.getItem(BUSINESS_PROFILE_STORAGE_KEY),
    )
    if (text === null) return null
    const envelope = decode(text, storedProfileSchema)
    return (envelope.resetGeneration ??
      INITIAL_APPLICATION_RESET_GENERATION) === generation
      ? envelope
      : null
  }

  function writeStored(envelope: StoredProfile) {
    browserStorage(() =>
      storage.setItem(BUSINESS_PROFILE_STORAGE_KEY, JSON.stringify(envelope)),
    )
  }

  function loadCurrent(): BusinessProfileVersion | null {
    const envelope = loadStored()
    return (
      envelope?.profileVersions.find(
        (version) => version.id === envelope.currentVersionId,
      ) ?? null
    )
  }

  return {
    /** The current profile together with the id of the version it was saved as. */
    async loadProfile(): Promise<BusinessProfileVersion | null> {
      return loadCurrent()
    },

    async saveProfile(
      profile: BusinessProfileDraft,
      generation = getGeneration(),
    ): Promise<BusinessProfileVersion> {
      const normalized = businessProfileDraftSchema.parse(profile)
      if (generation !== getGeneration())
        throw new ProfileFailure('reset', m.profile_reset_before_save())
      const previousVersions = loadStored(generation)?.profileVersions ?? []
      const version: BusinessProfileVersion = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        profile: normalized,
      }
      writeStored({
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        resetGeneration: generation,
        profileVersions: [...previousVersions, version],
        currentVersionId: version.id,
      })
      if (generation !== getGeneration())
        throw new ProfileFailure('reset', m.profile_reset_during_save())
      return version
    },

    async exportProfile(): Promise<string> {
      const current = loadCurrent()
      if (current === null) {
        throw new ProfileFailure('missing', m.profile_backup_missing())
      }
      return JSON.stringify(
        createBusinessProfileBackup(current.profile),
        null,
        2,
      )
    },

    /** Clears the current profile; its versions stay for archived invoices until a reset. */
    async deleteProfile(generation = getGeneration()): Promise<void> {
      if (generation !== getGeneration())
        throw new ProfileFailure('reset', m.profile_reset_before_delete())
      const envelope = loadStored(generation)
      if (!envelope || envelope.profileVersions.length === 0) {
        browserStorage(() => storage.removeItem(BUSINESS_PROFILE_STORAGE_KEY))
        return
      }
      writeStored({ ...envelope, currentVersionId: undefined })
    },

    /** The whole version history with the current pointer, for Backups. */
    async loadHistory(): Promise<{
      profileVersions: BusinessProfileVersion[]
      currentVersionId?: string
    }> {
      const envelope = loadStored()
      if (!envelope) return { profileVersions: [] }
      return envelope.currentVersionId === undefined
        ? { profileVersions: envelope.profileVersions }
        : {
            profileVersions: envelope.profileVersions,
            currentVersionId: envelope.currentVersionId,
          }
    },

    /** Appends versions with unknown ids; adopts a current version only while none is current. */
    async addVersions(
      versions: BusinessProfileVersion[],
      adoptCurrentId?: string,
      generation = getGeneration(),
    ): Promise<void> {
      const envelope = loadStored(generation)
      const existing = envelope?.profileVersions ?? []
      const known = new Set(existing.map((version) => version.id))
      const added = versions.filter((version) => !known.has(version.id))
      const profileVersions = [...existing, ...added]
      const currentVersionId =
        envelope?.currentVersionId ??
        (adoptCurrentId !== undefined &&
        profileVersions.some((version) => version.id === adoptCurrentId)
          ? adoptCurrentId
          : undefined)
      if (added.length === 0 && currentVersionId === envelope?.currentVersionId)
        return
      if (generation !== getGeneration())
        throw new ProfileFailure('reset', m.profile_reset_before_save())
      writeStored({
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        resetGeneration: generation,
        profileVersions,
        currentVersionId,
      })
      if (generation !== getGeneration())
        throw new ProfileFailure('reset', m.profile_reset_during_save())
    },

    async loadProfileVersion(id: string): Promise<BusinessProfileDraft | null> {
      return (
        loadStored()?.profileVersions.find((version) => version.id === id)
          ?.profile ?? null
      )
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
