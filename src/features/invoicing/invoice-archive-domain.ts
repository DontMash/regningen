import type { InvoiceDocument } from './generation-contract'
import type { ValidatedInvoice } from './validation-contract'
import type {
  ArchivedPdfFilename,
  ArchiveFilter,
  ArchiveListEntry,
  ContentHash,
  InvoiceArchive,
  InvoiceArchiveStorage,
  InvoiceRecord,
  InvoiceVersion,
  RecordCreation,
} from './invoice-archive-contract'

const TRAILING_DIGITS = /^(.*?)(\d+)$/

/** The number after the one with the highest numeric suffix; null when none fits. */
export function computeNextNumber(
  numbers: readonly string[],
  maxLength: number,
): string | null {
  let latest: {
    prefix: string
    digits: string
    value: number
    number: string
  } | null = null
  for (const number of numbers) {
    const match = TRAILING_DIGITS.exec(number)
    if (!match) continue
    const candidate = {
      prefix: match[1],
      digits: match[2],
      value: Number.parseInt(match[2], 10),
      number,
    }
    if (
      latest === null ||
      candidate.value > latest.value ||
      (candidate.value === latest.value && candidate.number > latest.number)
    ) {
      latest = candidate
    }
  }
  if (latest === null) return null
  const next = `${latest.prefix}${String(latest.value + 1).padStart(latest.digits.length, '0')}`
  return next.length > maxLength ? null : next
}

/** The later of the latest version's creation and the move to the trash. */
export function lastActivity(record: InvoiceRecord): string {
  const latestVersion = record.versions.at(-1)
  return record.deletedAt && latestVersion
    ? record.deletedAt > latestVersion.createdAt
      ? record.deletedAt
      : latestVersion.createdAt
    : (record.deletedAt ?? latestVersion?.createdAt ?? '')
}

/**
 * What the content hash of an Invoice Version covers: number, date, subject,
 * Recipient, VAT rate, ordered positions in cents and the Business Profile
 * Version. The Invoice Language is chosen per rendering and is not content.
 */
export function contentHashInput(
  invoice: ValidatedInvoice,
  profileVersionId: string,
) {
  return { invoice, profileVersionId }
}

/** Which version an archived Invoice gets for content with this hash. */
export function nextVersionFor(
  latest: { version: number; contentHash: string } | undefined,
  contentHash: string,
):
  | { status: 'created'; kind: 'new' | 'version'; version: number }
  | { status: 'unchanged' } {
  if (!latest) return { status: 'created', kind: 'new', version: 1 }
  if (latest.contentHash === contentHash) return { status: 'unchanged' }
  return { status: 'created', kind: 'version', version: latest.version + 1 }
}

export const archivedPdfFilename: ArchivedPdfFilename = (
  version,
  localizedName,
) => {
  const { number, date } = version.invoice
  const filename = localizedName({
    number: number.replace(/[^a-zA-Z0-9_-]/g, '_'),
    date,
  })
  return version.version > 1
    ? filename.replace(/\.pdf$/i, `-v${version.version}.pdf`)
    : filename
}

export function createInvoiceArchive(
  storage: InvoiceArchiveStorage,
  hash: ContentHash,
  now: () => string = () => new Date().toISOString(),
): InvoiceArchive {
  async function readAll(): Promise<InvoiceRecord[]> {
    return (await storage.load()) ?? []
  }

  /** Stores the records with one record replaced by its changed form. */
  function saveReplacing(records: InvoiceRecord[], changed: InvoiceRecord) {
    return storage.save(
      records.map((entry) =>
        entry.number === changed.number ? changed : entry,
      ),
    )
  }

  function latestVersion(record: InvoiceRecord): InvoiceVersion {
    const version = record.versions.at(-1)
    if (!version)
      throw new Error(`Invoice record ${record.number} has no versions.`)
    return version
  }

  return {
    async recordCreation(
      document: InvoiceDocument,
      profileVersionId: string,
    ): Promise<RecordCreation> {
      const records = await readAll()
      const number = document.invoice.number
      const contentHash = await hash(
        contentHashInput(document.invoice, profileVersionId),
      )
      const existing = records.find((record) => record.number === number)
      const versionAfter = (previous: number): InvoiceVersion => ({
        version: previous + 1,
        createdAt: now(),
        contentHash,
        profileVersionId,
        invoice: document.invoice,
        totals: document.totals,
      })
      if (!existing) {
        const version = versionAfter(0)
        const record: InvoiceRecord = { number, versions: [version] }
        await storage.save([...records, record])
        return { status: 'created', kind: 'new', record, version }
      }
      const latest = latestVersion(existing)
      if (latest.contentHash === contentHash) {
        return { status: 'unchanged', record: existing, version: latest }
      }
      const version = versionAfter(latest.version)
      const record: InvoiceRecord = {
        ...existing,
        versions: [...existing.versions, version],
      }
      await saveReplacing(records, record)
      return { status: 'created', kind: 'version', record, version }
    },

    async list(filter: ArchiveFilter): Promise<ArchiveListEntry[]> {
      const records = await readAll()
      return records
        .filter((record) =>
          filter === 'trash'
            ? record.deletedAt != null
            : record.deletedAt == null,
        )
        .map((record) => ({
          record,
          latest: latestVersion(record),
          lastActivity: lastActivity(record),
        }))
        .sort((a, b) => b.lastActivity.localeCompare(a.lastActivity))
    },

    pdfFilename: archivedPdfFilename,

    async get(number: string): Promise<InvoiceRecord | null> {
      return (
        (await readAll()).find((record) => record.number === number) ?? null
      )
    },

    async softDelete(number: string): Promise<InvoiceRecord | null> {
      const records = await readAll()
      const existing = records.find((record) => record.number === number)
      if (!existing || existing.deletedAt != null) return existing ?? null
      const record: InvoiceRecord = { ...existing, deletedAt: now() }
      await saveReplacing(records, record)
      return record
    },

    async restore(number: string): Promise<InvoiceRecord | null> {
      const records = await readAll()
      const existing = records.find((record) => record.number === number)
      if (!existing || existing.deletedAt == null) return existing ?? null
      const record: InvoiceRecord = { ...existing }
      delete record.deletedAt
      await saveReplacing(records, record)
      return record
    },

    async deletePermanently(number: string): Promise<boolean> {
      const records = await readAll()
      const remaining = records.filter((record) => record.number !== number)
      if (remaining.length === records.length) return false
      await storage.save(remaining)
      return true
    },

    async markIssued(
      number: string,
      version: number,
    ): Promise<InvoiceRecord | null> {
      const records = await readAll()
      const existing = records.find((record) => record.number === number)
      if (!existing) return null
      const target = existing.versions.find(
        (entry) => entry.version === version,
      )
      if (!target || target.issuedAt != null) return existing
      const issuedAt = now()
      const record: InvoiceRecord = {
        ...existing,
        versions: existing.versions.map((entry) =>
          entry === target ? { ...entry, issuedAt } : entry,
        ),
      }
      await saveReplacing(records, record)
      return record
    },

    async nextNumber(maxLength: number): Promise<string | null> {
      return computeNextNumber(
        (await readAll()).map((record) => record.number),
        maxLength,
      )
    },
  }
}
