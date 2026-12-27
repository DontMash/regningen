/**
 * Starts this tab's database worker. Vitest replaces this module with one that
 * runs the same worker code in the test process.
 */
import { CHANGE_CHANNEL } from './changes'
import type { DatabaseChange } from './changes'
import type {
  DatabaseRequest,
  DatabaseResponse,
  DatabaseTopic,
} from './protocol'

export interface DatabaseWorker {
  send: (request: DatabaseRequest) => void
  onResponse: (listener: (response: DatabaseResponse) => void) => void
  /** The worker script could not start or crashed. */
  onCrash: (listener: (message: string) => void) => void
  terminate: () => void
}

const tab = crypto.randomUUID()

/** The landing page shows only the business name from the database, so it can wait. */
async function landingPageLoaded() {
  if (
    !/^\/(de|en)?\/?$/.test(window.location.pathname) ||
    document.readyState === 'complete'
  )
    return
  await new Promise((resolve) =>
    window.addEventListener('load', resolve, { once: true }),
  )
}

export async function startDatabaseWorker(): Promise<DatabaseWorker> {
  await landingPageLoaded()
  const worker = new Worker(new URL('./database.worker.ts', import.meta.url), {
    type: 'module',
    name: tab,
  })
  return {
    send: (request) => worker.postMessage(request),
    onResponse: (listener) =>
      worker.addEventListener(
        'message',
        ({ data }: MessageEvent<DatabaseResponse>) => listener(data),
      ),
    onCrash: (listener) =>
      worker.addEventListener('error', (event) =>
        listener(event.message || 'The database worker failed to start.'),
      ),
    terminate: () => worker.terminate(),
  }
}

/** Changes committed by other tabs; this tab's own are left out. */
export function subscribeToDatabaseChanges(
  listener: (topics: DatabaseTopic[]) => void,
): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const channel = new BroadcastChannel(CHANGE_CHANNEL)
  channel.addEventListener(
    'message',
    ({ data }: MessageEvent<DatabaseChange>) => {
      if (data.source !== tab) listener(data.topics)
    },
  )
  return () => channel.close()
}
