/** Supported application-reset entry for the data the invoicing feature stores. */
import { database } from './database/client'
import { createDatabaseReset } from './database-stores'

/** Deletes every Business Profile Version and Invoice, including the Trash. */
export const resetInvoicingData = createDatabaseReset(database)
