import { z } from '@/lib/validation'
import * as m from '@/paraglide/messages'
import { ProfileFailure } from './profile-contract'
import type { BusinessProfileDraft } from './validation-contract'

export const BACKUP_FORMAT = 'regningen-business-profile'
export const BACKUP_VERSION = 1

export class InvalidBusinessProfileBackupError extends ProfileFailure {
  constructor(message: string, options?: ErrorOptions) {
    super('representation', message, options)
  }
}

/** Structural decoding accepts incomplete editable profiles, not business validity. */
export const businessProfileDraftSchema = z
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

/** Structural decoding of one Business Profile Version, shared with the other Backups. */
export const profileVersionSchema = z
  .object({
    id: z.string(),
    createdAt: z.string(),
    profile: businessProfileDraftSchema,
  })
  .strict()

export function createBusinessProfileBackup(profile: BusinessProfileDraft) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    profile,
  } as const
}

export function encodeBusinessProfileBackup(profile: BusinessProfileDraft) {
  return JSON.stringify(createBusinessProfileBackup(profile), null, 2)
}

export function parseBusinessProfileBackup(text: string): BusinessProfileDraft {
  let decoded: unknown
  try {
    decoded = JSON.parse(text)
  } catch (cause) {
    throw new InvalidBusinessProfileBackupError(
      m.profile_backup_invalid_json(),
      { cause },
    )
  }
  const result = businessProfileBackupSchema.safeParse(decoded)
  if (!result.success) {
    throw new InvalidBusinessProfileBackupError(
      m.profile_backup_invalid_format(),
      { cause: result.error },
    )
  }
  return result.data.profile
}
