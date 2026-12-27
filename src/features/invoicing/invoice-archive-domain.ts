import type {
  ArchivedPdfFilename,
  InvoiceRecord,
} from './invoice-archive-contract'
import type { ValidatedInvoice } from './validation-contract'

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
