import { Store } from '@tanstack/store'
import {
  startDatabaseWorker,
  subscribeToDatabaseChanges,
} from '@/features/invoicing/database/start-worker'
import type { DatabaseWorker } from '@/features/invoicing/database/start-worker'
import type {
  DatabaseErrorKind,
  DatabaseInput,
  DatabaseOperation,
  DatabaseResponse,
  DatabaseResult,
  DatabaseTopic,
} from './protocol'

/** Failures callers see; the others block the tab instead (see `databaseBlock`). */
export type DatabaseFailureKind = Exclude<
  DatabaseErrorKind,
  'outdated' | 'migration'
>

/** A failed database operation as the page sees it; stores translate it. */
export class DatabaseFailure extends Error {
  constructor(
    public readonly kind: DatabaseFailureKind,
    message: string,
    public readonly code?: number,
  ) {
    super(message)
    this.name = 'DatabaseFailure'
  }
}

/**
 * Set once this tab must stop using the database: a newer app changed its
 * schema (`outdated`), or it could not be upgraded (`migration`).
 */
export const databaseBlock = new Store<{
  reason: 'outdated' | 'migration' | null
}>({ reason: null })

/**
 * What a blocked tab's calls return. The reload prompt is the only
 * explanation, so callers neither finish nor report a failure of their own.
 */
function untilReload(): Promise<never> {
  return new Promise(() => {})
}

type Pending = {
  resolve: (result: unknown) => void
  reject: (error: DatabaseFailure) => void
}

/** One message per operation to this tab's worker, which starts on first use. */
export function createDatabaseClient(start: () => Promise<DatabaseWorker>) {
  const pending = new Map<number, Pending>()
  let nextId = 0
  let worker: Promise<DatabaseWorker> | undefined

  function settle(response: DatabaseResponse) {
    const request = pending.get(response.id)
    pending.delete(response.id)
    if (!request) return
    if ('result' in response) {
      request.resolve(response.result)
      return
    }
    const { kind, message, code } = response.error
    if (kind === 'outdated' || kind === 'migration') {
      databaseBlock.setState(() => ({ reason: kind }))
      return
    }
    request.reject(new DatabaseFailure(kind, message, code))
  }

  function crashed(message: string) {
    const failure = new DatabaseFailure('unavailable', message)
    for (const request of pending.values()) request.reject(failure)
    pending.clear()
    void worker?.then((started) => started.terminate())
    // The next operation starts a new worker.
    worker = undefined
  }

  async function open() {
    const started = await start()
    started.onResponse(settle)
    started.onCrash(crashed)
    return started
  }

  return {
    async call<TOperation extends DatabaseOperation>(
      operation: TOperation,
      input: DatabaseInput<TOperation>,
    ): Promise<DatabaseResult<TOperation>> {
      if (databaseBlock.state.reason) return untilReload()
      let started: DatabaseWorker
      try {
        started = await (worker ??= open())
      } catch (cause) {
        worker = undefined
        throw new DatabaseFailure(
          'unavailable',
          cause instanceof Error ? cause.message : String(cause),
        )
      }
      const id = nextId++
      const result = new Promise<unknown>((resolve, reject) =>
        pending.set(id, { resolve, reject }),
      )
      started.send({ id, operation, input })
      // The worker answers each operation with its own result type.
      return (await result) as DatabaseResult<TOperation>
    },
  }
}

export type DatabaseClient = ReturnType<typeof createDatabaseClient>

/** This tab's database; browser access is deferred until the first operation. */
export const database: DatabaseClient =
  createDatabaseClient(startDatabaseWorker)

/** Changes other tabs committed. */
export function subscribeToChanges(
  topic: DatabaseTopic,
  listener: () => void,
): () => void {
  if (typeof window === 'undefined') return () => {}
  return subscribeToDatabaseChanges((topics) => {
    if (topics.includes(topic)) listener()
  })
}
