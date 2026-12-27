import { sha256ContentHash } from '../invoice-archive-hash'
import { connectToBrowserDatabase } from './browser-connection'
import { createRequestHandler } from './handler'
import { migrations } from './migrations'
import { createDatabaseOperations } from './operations'
import type { DatabaseRequest, DatabaseResponse } from './protocol'
import { CHANGE_CHANNEL } from './changes'
import type { DatabaseChange } from './changes'
import { createTransactions } from './transaction'

const changes = new BroadcastChannel(CHANGE_CHANNEL)

const handle = createRequestHandler(
  createDatabaseOperations({
    transaction: createTransactions(connectToBrowserDatabase, migrations),
    // The page names its worker after its tab, so it can ignore its own changes.
    announce: (topics) =>
      changes.postMessage({
        source: self.name,
        topics,
      } satisfies DatabaseChange),
    hash: sha256ContentHash,
    now: () => new Date().toISOString(),
    newId: () => crypto.randomUUID(),
  }),
)

addEventListener('message', ({ data }: MessageEvent<DatabaseRequest>) => {
  void handle(data).then((response) =>
    postMessage(response satisfies DatabaseResponse),
  )
})
