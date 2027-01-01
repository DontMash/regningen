/** Vitest's replacement for `src/features/invoicing/database/start-worker.ts`. */
import type { DatabaseWorker } from '@/features/invoicing/database/start-worker'
import type { DatabaseTopic } from '@/features/invoicing/database/protocol'
import { answer, subscribeToTestDatabaseChanges } from './database'

export type { DatabaseWorker }

export function startDatabaseWorker(): Promise<DatabaseWorker> {
  const listeners: Array<Parameters<DatabaseWorker['onResponse']>[0]> = []
  return Promise.resolve({
    send(request) {
      void answer(request).then((response) =>
        listeners.forEach((listener) => listener(response)),
      )
    },
    onResponse: (listener) => listeners.push(listener),
    onCrash: () => {},
    terminate: () => {},
  })
}

export function subscribeToDatabaseChanges(
  listener: (topics: DatabaseTopic[]) => void,
): () => void {
  return subscribeToTestDatabaseChanges(listener)
}
