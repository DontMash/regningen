import { z } from '@/lib/validation'
import type {
  BackupFormat,
  BackupKind,
  BackupRejectionReason,
  DecodedBackup,
  FullBackup,
  InvoiceArchiveBackup,
} from './backup-contract'
import { invoiceRecordSchema } from './invoice-archive-repository'
import {
  BACKUP_FORMAT as BUSINESS_PROFILE_BACKUP_FORMAT,
  businessProfileBackupSchema,
  createBusinessProfileBackup,
  profileVersionSchema,
} from './business-profile-repository'

const ARCHIVE_FORMAT = 'regningen-invoice-archive'
const FULL_FORMAT = 'regningen-full-backup'
const FORMAT_VERSION = 1

const archiveBackupSchema = z
  .object({
    format: z.literal(ARCHIVE_FORMAT),
    version: z.literal(FORMAT_VERSION),
    exportedAt: z.string(),
    invoices: z.array(invoiceRecordSchema),
    profileVersions: z.array(profileVersionSchema),
  })
  .strict()

const preferencesSchema = z
  .object({
    invoiceLanguage: z.enum(['auto', 'de', 'en']),
    interfaceLanguage: z.enum(['de', 'en']),
    theme: z.enum(['auto', 'light', 'dark']),
    pdfNotifications: z.boolean(),
    acknowledgedReleaseNotes: z.array(z.string()),
  })
  .strict()

const fullBackupSchema = z
  .object({
    format: z.literal(FULL_FORMAT),
    version: z.literal(FORMAT_VERSION),
    exportedAt: z.string(),
    businessProfile: z.unknown(),
    invoiceArchive: z.unknown(),
    profileVersions: z.array(profileVersionSchema),
    currentProfileVersionId: z.string().optional(),
    preferences: preferencesSchema,
  })
  .strict()

class Rejection extends Error {
  constructor(public readonly reason: BackupRejectionReason) {
    super(reason)
  }
}

/** Checks the format id and version before the content, so newer files are named as such. */
function decodeEnvelope<T>(
  value: unknown,
  format: string,
  schema: z.ZodType<T>,
): T {
  if (
    typeof value !== 'object' ||
    value === null ||
    (value as { format?: unknown }).format !== format
  )
    throw new Rejection('wrong-format')
  const version = (value as { version?: unknown }).version
  if (typeof version === 'number' && version > FORMAT_VERSION)
    throw new Rejection('newer-version')
  const result = schema.safeParse(value)
  if (!result.success) throw new Rejection('invalid-content')
  return result.data
}

function decodeArchive(value: unknown): InvoiceArchiveBackup {
  const { exportedAt, invoices, profileVersions } = decodeEnvelope(
    value,
    ARCHIVE_FORMAT,
    archiveBackupSchema,
  )
  return { exportedAt, invoices, profileVersions }
}

function decodeFull(value: unknown): FullBackup {
  const envelope = decodeEnvelope(value, FULL_FORMAT, fullBackupSchema)
  const backup: FullBackup = {
    exportedAt: envelope.exportedAt,
    businessProfile:
      envelope.businessProfile === null
        ? null
        : decodeEnvelope(
            envelope.businessProfile,
            BUSINESS_PROFILE_BACKUP_FORMAT,
            businessProfileBackupSchema,
          ).profile,
    invoiceArchive: decodeArchive(envelope.invoiceArchive),
    profileVersions: envelope.profileVersions,
    preferences: envelope.preferences,
  }
  if (envelope.currentProfileVersionId !== undefined) {
    if (
      !envelope.profileVersions.some(
        (version) => version.id === envelope.currentProfileVersionId,
      )
    )
      throw new Rejection('invalid-content')
    backup.currentProfileVersionId = envelope.currentProfileVersionId
  }
  return backup
}

function encodeArchive(backup: InvoiceArchiveBackup) {
  return {
    format: ARCHIVE_FORMAT,
    version: FORMAT_VERSION,
    exportedAt: backup.exportedAt,
    invoices: backup.invoices,
    profileVersions: backup.profileVersions,
  }
}

function encodeFull(backup: FullBackup) {
  return {
    format: FULL_FORMAT,
    version: FORMAT_VERSION,
    exportedAt: backup.exportedAt,
    businessProfile:
      backup.businessProfile === null
        ? null
        : createBusinessProfileBackup(backup.businessProfile),
    invoiceArchive: encodeArchive(backup.invoiceArchive),
    profileVersions: backup.profileVersions,
    ...(backup.currentProfileVersionId === undefined
      ? {}
      : { currentProfileVersionId: backup.currentProfileVersionId }),
    preferences: backup.preferences,
  }
}

/** Versioned JSON Backup files, independent of how the data is stored in this browser. */
export const jsonBackupFormat: BackupFormat = {
  encode(decoded: DecodedBackup) {
    const value =
      decoded.kind === 'archive'
        ? encodeArchive(decoded.backup)
        : encodeFull(decoded.backup)
    return JSON.stringify(value, null, 2)
  },
  decode(kind: BackupKind, text: string) {
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      return { status: 'rejected', reason: 'invalid-json' }
    }
    try {
      return {
        status: 'decoded',
        decoded:
          kind === 'archive'
            ? { kind, backup: decodeArchive(value) }
            : { kind, backup: decodeFull(value) },
      }
    } catch (error) {
      if (error instanceof Rejection)
        return { status: 'rejected', reason: error.reason }
      throw error
    }
  },
}
