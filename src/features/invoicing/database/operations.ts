import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm'
import type {
  ArchiveListEntry,
  InvoiceRecord,
  InvoiceVersion,
  RecordCreation,
} from '../invoice-archive-contract'
import {
  computeNextNumber,
  contentHashInput,
  lastActivity,
  nextVersionFor,
} from '../invoice-archive-domain'
import { checkBackupIntegrity, planBackupData } from '../backup-domain'
import type { BusinessProfileVersion } from '../profile-contract'
import type { BusinessProfileDraft, VatRate } from '../validation-contract'
import type { DatabaseOperations, DatabaseTopic } from './protocol'
import {
  businessProfileVersion,
  currentBusinessProfile,
  invoice,
  invoicePosition,
  invoiceVersion,
} from './schema'
import type { Transaction, Transactions } from './transaction'

type ProfileVersionRow = typeof businessProfileVersion.$inferSelect
type InvoiceVersionRow = typeof invoiceVersion.$inferSelect
type PositionRow = typeof invoicePosition.$inferSelect

function profileVersionOf({
  id,
  createdAt,
  ...profile
}: ProfileVersionRow): BusinessProfileVersion {
  return { id, createdAt, profile }
}

function profileVersionRow(version: BusinessProfileVersion): ProfileVersionRow {
  return { id: version.id, createdAt: version.createdAt, ...version.profile }
}

function invoiceVersionOf(
  row: InvoiceVersionRow,
  positions: PositionRow[],
): InvoiceVersion {
  return {
    version: row.version,
    createdAt: row.createdAt,
    ...(row.issuedAt === null ? {} : { issuedAt: row.issuedAt }),
    contentHash: row.contentHash,
    profileVersionId: row.profileVersionId,
    invoice: {
      number: row.number,
      date: row.date,
      subject: row.subject,
      company: row.company,
      name: row.name,
      street: row.street,
      postalCode: row.postalCode,
      town: row.town,
      // The domain wrote it from its supported rates.
      rate: row.vatRate as VatRate,
      positions: positions.map(({ description, grossAmount }) => ({
        description,
        grossAmount,
      })),
    },
    totals: { gross: row.gross, net: row.net, tax: row.tax },
  }
}

/** Positions first: the version's insert trigger checks that it sums them. */
async function insertVersion(
  tx: Transaction,
  number: string,
  version: InvoiceVersion,
) {
  const { positions, rate, ...content } = version.invoice
  if (positions.length > 0)
    await tx.insert(invoicePosition).values(
      positions.map((position, index) => ({
        number,
        version: version.version,
        position: index,
        description: position.description,
        grossAmount: position.grossAmount,
      })),
    )
  await tx.insert(invoiceVersion).values({
    ...content,
    number,
    version: version.version,
    createdAt: version.createdAt,
    issuedAt: version.issuedAt ?? null,
    contentHash: version.contentHash,
    profileVersionId: version.profileVersionId,
    vatRate: rate,
    ...version.totals,
  })
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const group = groups.get(key(row))
    if (group) group.push(row)
    else groups.set(key(row), [row])
  }
  return groups
}

/** Whole records, versions oldest first, for the given numbers or all. */
async function loadRecords(
  tx: Transaction,
  filter?: { numbers?: string[]; trashed?: boolean },
): Promise<InvoiceRecord[]> {
  const conditions = [
    filter?.numbers ? inArray(invoice.number, filter.numbers) : undefined,
    filter?.trashed === undefined
      ? undefined
      : filter.trashed
        ? isNotNull(invoice.deletedAt)
        : isNull(invoice.deletedAt),
  ]
  const invoices = await tx
    .select()
    .from(invoice)
    .where(and(...conditions))
  if (invoices.length === 0) return []
  const numbers = invoices.map(({ number }) => number)
  const versions = await tx
    .select()
    .from(invoiceVersion)
    .where(inArray(invoiceVersion.number, numbers))
    .orderBy(asc(invoiceVersion.number), asc(invoiceVersion.version))
  const positions = await tx
    .select()
    .from(invoicePosition)
    .where(inArray(invoicePosition.number, numbers))
    .orderBy(
      asc(invoicePosition.number),
      asc(invoicePosition.version),
      asc(invoicePosition.position),
    )
  const positionsOf = groupBy(
    positions,
    (row) => `${row.version}:${row.number}`,
  )
  const versionsOf = groupBy(versions, (row) => row.number)
  return invoices.map((row) => ({
    number: row.number,
    versions: (versionsOf.get(row.number) ?? []).map((version) =>
      invoiceVersionOf(
        version,
        positionsOf.get(`${version.version}:${version.number}`) ?? [],
      ),
    ),
    ...(row.deletedAt === null ? {} : { deletedAt: row.deletedAt }),
  }))
}

async function loadRecord(tx: Transaction, number: string) {
  return (await loadRecords(tx, { numbers: [number] })).at(0) ?? null
}

async function insertRecord(tx: Transaction, record: InvoiceRecord) {
  await tx
    .insert(invoice)
    .values({ number: record.number, deletedAt: record.deletedAt ?? null })
  for (const version of record.versions)
    await insertVersion(tx, record.number, version)
}

async function loadProfileVersions(tx: Transaction) {
  return (
    await tx
      .select()
      .from(businessProfileVersion)
      .orderBy(asc(businessProfileVersion.createdAt))
  ).map(profileVersionOf)
}

async function loadCurrentProfileVersionId(tx: Transaction) {
  return (
    await tx
      .select({ versionId: currentBusinessProfile.versionId })
      .from(currentBusinessProfile)
  ).at(0)?.versionId
}

export type DatabaseCollaborators = {
  transaction: Transactions
  /** Tells the other tabs what a committed change touched. */
  announce: (topics: DatabaseTopic[]) => void
  hash: (value: unknown) => Promise<string>
  now: () => string
  newId: () => string
}

/** The operations the database worker runs, each one transaction. */
export function createDatabaseOperations({
  transaction,
  announce,
  hash,
  now,
  newId,
}: DatabaseCollaborators): DatabaseOperations {
  /** Runs a change and announces it once it has committed. */
  async function change<T>(
    topics: DatabaseTopic[],
    run: (tx: Transaction) => Promise<T>,
  ): Promise<T> {
    const result = await transaction(run)
    announce(topics)
    return result
  }

  async function changeRecord(
    number: string,
    run: (tx: Transaction, record: InvoiceRecord) => Promise<boolean>,
  ) {
    return change(['invoices'], async (tx) => {
      const record = await loadRecord(tx, number)
      if (!record) return null
      return (await run(tx, record)) ? loadRecord(tx, number) : record
    })
  }

  return {
    loadCurrentProfile: () =>
      transaction(async (tx) => {
        const row = (
          await tx
            .select({ version: businessProfileVersion })
            .from(currentBusinessProfile)
            .innerJoin(
              businessProfileVersion,
              eq(currentBusinessProfile.versionId, businessProfileVersion.id),
            )
        ).at(0)
        return row ? profileVersionOf(row.version) : null
      }),

    saveProfile: (profile: BusinessProfileDraft) =>
      change(['business-profile'], async (tx) => {
        const version: BusinessProfileVersion = {
          id: newId(),
          createdAt: now(),
          profile,
        }
        await tx
          .insert(businessProfileVersion)
          .values(profileVersionRow(version))
        await tx
          .insert(currentBusinessProfile)
          .values({ versionId: version.id })
          .onConflictDoUpdate({
            target: currentBusinessProfile.singleton,
            set: { versionId: version.id },
          })
        return version
      }),

    deleteCurrentProfile: () =>
      change(['business-profile'], async (tx) => {
        await tx.delete(currentBusinessProfile)
      }),

    loadProfileVersion: (id) =>
      transaction(async (tx) => {
        const row = (
          await tx
            .select()
            .from(businessProfileVersion)
            .where(eq(businessProfileVersion.id, id))
        ).at(0)
        return row ? profileVersionOf(row).profile : null
      }),

    async archiveInvoice({ invoice: content, totals, profileVersionId }) {
      // Hashing is slow and needs no data, so it happens before the transaction.
      const contentHash = await hash(
        contentHashInput(content, profileVersionId),
      )
      return change(['invoices'], async (tx): Promise<RecordCreation> => {
        const { number } = content
        const existing = await loadRecord(tx, number)
        const latest = existing?.versions.at(-1)
        const decision = nextVersionFor(latest, contentHash)
        if (decision.status === 'unchanged' && existing && latest)
          return { status: 'unchanged', record: existing, version: latest }
        const version: InvoiceVersion = {
          version: decision.status === 'created' ? decision.version : 1,
          createdAt: now(),
          contentHash,
          profileVersionId,
          invoice: content,
          totals,
        }
        if (!existing) await tx.insert(invoice).values({ number })
        await insertVersion(tx, number, version)
        const record = await loadRecord(tx, number)
        if (!record) throw new Error(`Invoice ${number} was not archived.`)
        return {
          status: 'created',
          kind: existing ? 'version' : 'new',
          record,
          version,
        }
      })
    },

    listInvoices: (filter) =>
      transaction(async (tx) =>
        (await loadRecords(tx, { trashed: filter === 'trash' }))
          .flatMap((record): ArchiveListEntry[] => {
            const latest = record.versions.at(-1)
            return latest
              ? [{ record, latest, lastActivity: lastActivity(record) }]
              : []
          })
          .sort((a, b) => b.lastActivity.localeCompare(a.lastActivity)),
      ),

    findInvoice: (number) => transaction((tx) => loadRecord(tx, number)),

    trashInvoice: (number) =>
      changeRecord(number, async (tx, record) => {
        if (record.deletedAt != null) return false
        await tx
          .update(invoice)
          .set({ deletedAt: now() })
          .where(eq(invoice.number, number))
        return true
      }),

    restoreInvoice: (number) =>
      changeRecord(number, async (tx, record) => {
        if (record.deletedAt == null) return false
        await tx
          .update(invoice)
          .set({ deletedAt: null })
          .where(eq(invoice.number, number))
        return true
      }),

    deleteInvoice: (number) =>
      change(['invoices'], async (tx) => {
        // Its versions and their positions go with it.
        const deleted = await tx
          .delete(invoice)
          .where(eq(invoice.number, number))
          .returning({ number: invoice.number })
        return deleted.length > 0
      }),

    markInvoiceIssued: ({ number, version }) =>
      changeRecord(number, async (tx, record) => {
        const target = record.versions.find(
          (entry) => entry.version === version,
        )
        if (!target || target.issuedAt != null) return false
        await tx
          .update(invoiceVersion)
          .set({ issuedAt: now() })
          .where(
            and(
              eq(invoiceVersion.number, number),
              eq(invoiceVersion.version, version),
            ),
          )
        return true
      }),

    nextInvoiceNumber: (maxLength) =>
      transaction(async (tx) =>
        computeNextNumber(
          (await tx.select({ number: invoice.number }).from(invoice)).map(
            ({ number }) => number,
          ),
          maxLength,
        ),
      ),

    exportAllData: () =>
      transaction(async (tx) => {
        const currentProfileVersionId = await loadCurrentProfileVersionId(tx)
        return {
          invoices: await loadRecords(tx),
          profileVersions: await loadProfileVersions(tx),
          ...(currentProfileVersionId === undefined
            ? {}
            : { currentProfileVersionId }),
        }
      }),

    async planImport(data) {
      const rejection = await checkBackupIntegrity(data.invoices, hash)
      if (rejection) return { status: 'rejected', reason: rejection }
      return transaction(async (tx) => {
        const numbers = data.invoices.map(({ number }) => number)
        const local = await tx
          .select({ number: invoice.number })
          .from(invoice)
          .where(inArray(invoice.number, numbers))
        const profileVersionIds = await tx
          .select({ id: businessProfileVersion.id })
          .from(businessProfileVersion)
        const currentProfileVersionId = await loadCurrentProfileVersionId(tx)
        return planBackupData(data, {
          numbers: new Set(local.map(({ number }) => number)),
          profileVersionIds: new Set(profileVersionIds.map(({ id }) => id)),
          ...(currentProfileVersionId === undefined
            ? {}
            : { currentProfileVersionId }),
        })
      })
    },

    applyImport: (plan) =>
      change(['business-profile', 'invoices'], async (tx) => {
        const knownVersions = new Set(
          (
            await tx
              .select({ id: businessProfileVersion.id })
              .from(businessProfileVersion)
          ).map(({ id }) => id),
        )
        const addedVersions = plan.profileVersions.filter(
          (version) => !knownVersions.has(version.id),
        )
        if (addedVersions.length > 0)
          await tx
            .insert(businessProfileVersion)
            .values(addedVersions.map(profileVersionRow))
        if (plan.adoptCurrentProfileVersionId !== undefined)
          // Only while none is current: a profile saved since planning wins.
          await tx
            .insert(currentBusinessProfile)
            .values({ versionId: plan.adoptCurrentProfileVersionId })
            .onConflictDoNothing()
        // A number archived since planning is skipped, never replaced.
        const taken = new Set(
          (
            await tx
              .select({ number: invoice.number })
              .from(invoice)
              .where(
                inArray(
                  invoice.number,
                  plan.invoices.map(({ number }) => number),
                ),
              )
          ).map(({ number }) => number),
        )
        const added = plan.invoices.filter(
          (record) => !taken.has(record.number),
        )
        for (const record of added) await insertRecord(tx, record)
        return {
          addedInvoices: added.length,
          addedProfileVersions: addedVersions.length,
          skippedNumbers: [
            ...plan.skippedNumbers,
            ...plan.invoices
              .filter((record) => taken.has(record.number))
              .map((record) => record.number),
          ],
        }
      }),

    reset: () =>
      change(['business-profile', 'invoices'], async (tx) => {
        await tx.delete(invoicePosition)
        await tx.delete(invoiceVersion)
        await tx.delete(invoice)
        await tx.delete(currentBusinessProfile)
        await tx.delete(businessProfileVersion)
      }),
  }
}
