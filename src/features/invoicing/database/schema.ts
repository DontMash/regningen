import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core'

/*
 * Dates and times are the ISO strings the domain uses; amounts are integer
 * cents. Drizzle generates neither triggers nor deferred foreign keys, so the
 * migration that creates these tables adds both by hand.
 */

export const businessProfileVersion = sqliteTable('business_profile_version', {
  id: text().primaryKey(),
  createdAt: text('created_at').notNull(),
  businessName: text('business_name').notNull(),
  serviceDescription: text('service_description').notNull(),
  ownerName: text('owner_name').notNull(),
  street: text().notNull(),
  postalCode: text('postal_code').notNull(),
  town: text().notNull(),
  phone: text().notNull(),
  mobile: text().notNull(),
  iban: text().notNull(),
  vatId: text('vat_id').notNull(),
  taxNumber: text('tax_number').notNull(),
})

/** At most one row: deleting the Business Profile removes it and keeps the versions. */
export const currentBusinessProfile = sqliteTable(
  'current_business_profile',
  {
    singleton: integer().primaryKey().default(1),
    versionId: text('version_id')
      .notNull()
      .references(() => businessProfileVersion.id, { onDelete: 'restrict' }),
  },
  (table) => [
    check('current_business_profile_single_row', sql`${table.singleton} = 1`),
  ],
)

/** A trashed Invoice keeps its row, and so its number stays reserved. */
export const invoice = sqliteTable('invoice', {
  number: text().primaryKey(),
  deletedAt: text('deleted_at'),
})

/** Totals are the printed facts, computed by the domain and never recomputed. */
export const invoiceVersion = sqliteTable(
  'invoice_version',
  {
    number: text()
      .notNull()
      .references(() => invoice.number, { onDelete: 'cascade' }),
    version: integer().notNull(),
    createdAt: text('created_at').notNull(),
    issuedAt: text('issued_at'),
    contentHash: text('content_hash').notNull(),
    profileVersionId: text('profile_version_id')
      .notNull()
      .references(() => businessProfileVersion.id, { onDelete: 'restrict' }),
    date: text().notNull(),
    subject: text().notNull(),
    company: text().notNull(),
    name: text().notNull(),
    street: text().notNull(),
    postalCode: text('postal_code').notNull(),
    town: text().notNull(),
    vatRate: integer('vat_rate').notNull(),
    gross: integer().notNull(),
    net: integer().notNull(),
    tax: integer().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.number, table.version] }),
    check('invoice_version_number', sql`${table.version} > 0`),
    check(
      'invoice_version_totals',
      sql`${table.net} + ${table.tax} = ${table.gross}`,
    ),
  ],
)

/**
 * Inserted before their Invoice Version, whose insert trigger checks that its
 * gross is their sum. The foreign key is therefore checked only at commit.
 */
export const invoicePosition = sqliteTable(
  'invoice_position',
  {
    number: text().notNull(),
    version: integer().notNull(),
    /** The place in the order, from 0. */
    position: integer().notNull(),
    description: text().notNull(),
    grossAmount: integer('gross_amount').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.number, table.version, table.position] }),
    foreignKey({
      columns: [table.number, table.version],
      foreignColumns: [invoiceVersion.number, invoiceVersion.version],
    }).onDelete('cascade'),
  ],
)
