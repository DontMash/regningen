import type {
  BusinessProfile,
  BusinessProfileDraft,
  BusinessValidation,
  ValidationFailure,
  ValidationOutcome,
} from './validation-contract'

/** One saved state of the Business Profile; archived Invoice Versions refer to it by id. */
export type BusinessProfileVersion = {
  id: string
  createdAt: string
  profile: BusinessProfileDraft
}

export type ProfileSaveOutcome =
  | { valid: true; version: BusinessProfileVersion }
  | { valid: false; failures: ValidationFailure[] }

/** Expected operational failures only. Arbitrary defects must retain their identity. */
export class ProfileFailure extends Error {
  constructor(
    public readonly reason:
      'storage' | 'representation' | 'reset' | 'missing' | 'backup',
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'ProfileFailure'
  }
}

export function isProfileStorageFailure(
  error: unknown,
): error is ProfileFailure {
  return (
    error instanceof ProfileFailure &&
    (error.reason === 'storage' || error.reason === 'representation')
  )
}

/** Persistence accepts structurally supported working data; it does not assert business validity. */
export interface ProfilePersistence {
  /** The current profile together with its version id, read as one value. */
  loadProfile: () => Promise<BusinessProfileVersion | null>
  /** Appends a version and makes it current. */
  saveProfile: (
    profile: BusinessProfileDraft,
    generation?: string,
  ) => Promise<BusinessProfileVersion>
  /** Clears the current profile; its versions remain until an application reset. */
  deleteProfile: (generation?: string) => Promise<void>
  exportProfile: () => Promise<string>
  /** Append-only profile version history referenced by archived invoices. */
  loadProfileVersion: (id: string) => Promise<BusinessProfileDraft | null>
}

/**
 * The saved Business Profile and its versions in this browser. Each operation
 * is one transaction that every tab sees. It stores structurally supported
 * working data and does not assert business validity. Expected failures
 * reject with ProfileFailure('storage').
 */
export interface BusinessProfileStore {
  /** The current profile together with its version id, read as one value. */
  loadCurrent: () => Promise<BusinessProfileVersion | null>
  /** Appends a version and makes it current. */
  save: (profile: BusinessProfileDraft) => Promise<BusinessProfileVersion>
  /** Clears the current profile; its versions remain until an application reset. */
  deleteCurrent: () => Promise<void>
  /** A version referenced by archived invoices; null when it does not exist. */
  loadVersion: (id: string) => Promise<BusinessProfileDraft | null>
}

export type ProfileReadiness =
  | { ready: true; profile: BusinessProfile }
  | { ready: false; reason: 'missing' | 'incomplete' | 'unavailable' }

/** Save validates before any persistence effect. Expected operational failures reject with ProfileFailure and preserved cause; defects are not storage failures. */
export interface ProfileOperations {
  fieldLimits: BusinessValidation['profileFieldLimits']
  validate: (input: BusinessProfileDraft) => ValidationOutcome<BusinessProfile>
  readiness: (
    input: BusinessProfileDraft | null | undefined,
    unavailable?: boolean,
  ) => ProfileReadiness
  save: (
    input: BusinessProfileDraft,
    generation?: string,
  ) => Promise<ProfileSaveOutcome>
  load: () => Promise<BusinessProfileVersion | null>
  delete: (generation?: string) => Promise<void>
  export: () => Promise<string>
  loadProfileVersion: (id: string) => Promise<BusinessProfileDraft | null>
}
export interface ProfileBackup {
  read: (file: File) => Promise<BusinessProfileDraft>
  download: (contents: string) => void
}
