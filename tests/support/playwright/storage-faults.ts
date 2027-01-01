import type { JSHandle, Page } from '@playwright/test'
import type { DatabaseOperation } from '../../../src/features/invoicing/database/protocol'

const releaseNotesStorageKey = 'regningen.release-notes.acknowledged-versions'
const invoiceDraftStorageKey = 'regningen.invoice-draft'

type DraftStorageFault = 'access' | 'read' | 'write' | 'remove'

function installDraftStorageFault({
  storageKey,
  fault,
}: {
  storageKey: string
  fault: DraftStorageFault
}) {
  if (fault === 'access') {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'sessionStorage')
    if (!descriptor) throw new Error('Session storage descriptor unavailable')
    Object.defineProperty(window, 'sessionStorage', {
      configurable: true,
      get() {
        throw new Error('Injected draft-session access failure')
      },
    })
    return () => Object.defineProperty(window, 'sessionStorage', descriptor)
  }

  const session = window.sessionStorage
  const { getItem, setItem, removeItem } = Storage.prototype
  Storage.prototype.getItem = function (key) {
    if (this === session && key === storageKey && fault === 'read') {
      throw new Error('Injected draft-session read failure')
    }
    return getItem.call(this, key)
  }
  Storage.prototype.setItem = function (key, value) {
    if (this === session && key === storageKey && fault === 'write') {
      throw new Error('Injected draft-session write failure')
    }
    return setItem.call(this, key, value)
  }
  Storage.prototype.removeItem = function (key) {
    if (this === session && key === storageKey && fault === 'remove') {
      throw new Error('Injected draft-session removal failure')
    }
    return removeItem.call(this, key)
  }
  return () => {
    Storage.prototype.getItem = getItem
    Storage.prototype.setItem = setItem
    Storage.prototype.removeItem = removeItem
  }
}

/**
 * Answers or delays database worker requests at the message boundary, the way
 * a failing or busy database would. Runs in the page.
 */
function interceptDatabaseRequests({
  operations,
  mode,
}: {
  operations: DatabaseOperation[]
  mode: 'fail' | 'hold'
}) {
  const postMessage = Worker.prototype.postMessage
  const held: Array<() => void> = []
  let active = true
  Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
    const [request] = args as [{ id?: unknown; operation?: unknown } | null]
    const forward = () => postMessage.apply(this, args as never)
    if (
      !active ||
      typeof request?.id !== 'number' ||
      typeof request.operation !== 'string' ||
      !operations.includes(request.operation as DatabaseOperation)
    )
      return forward()
    if (mode === 'hold') {
      held.push(forward)
      return
    }
    const { id } = request
    setTimeout(() =>
      this.dispatchEvent(
        new MessageEvent('message', {
          data: {
            id,
            error: {
              kind: 'storage',
              message: 'Injected database failure',
              code: 13,
            },
          },
        }),
      ),
    )
  } as typeof postMessage
  return () => {
    active = false
    Worker.prototype.postMessage = postMessage
    for (const send of held.splice(0)) send()
  }
}

function intercepted(
  operations: DatabaseOperation[],
  mode: 'fail' | 'hold',
): { operations: DatabaseOperation[]; mode: 'fail' | 'hold' } {
  return { operations, mode }
}

export class StorageFaults {
  private themeFaultCleanup: JSHandle<() => void> | null = null
  private draftFaultCleanup: JSHandle<() => void> | null = null
  private databaseResetCleanup: JSHandle<() => void> | null = null
  private profileWriteCleanup: JSHandle<() => void> | null = null

  constructor(private readonly page: Page) {}

  async preventThemePersistence(fault: 'access' | 'write') {
    this.themeFaultCleanup = await this.page.evaluateHandle((kind) => {
      if (kind === 'access') {
        const descriptor = Object.getOwnPropertyDescriptor(
          window,
          'localStorage',
        )
        if (!descriptor) throw new Error('Local storage descriptor unavailable')
        Object.defineProperty(window, 'localStorage', {
          configurable: true,
          get() {
            throw new DOMException(
              'Injected appearance access failure',
              'SecurityError',
            )
          },
        })
        return () => Object.defineProperty(window, 'localStorage', descriptor)
      }
      const local = window.localStorage
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (this === local && key === 'theme') {
          throw new DOMException(
            'Injected appearance write failure',
            'QuotaExceededError',
          )
        }
        return setItem.call(this, key, value)
      }
      return () => {
        Storage.prototype.setItem = setItem
      }
    }, fault)
  }

  async restoreThemePersistence() {
    await this.themeFaultCleanup?.evaluate((restore) => restore())
    await this.themeFaultCleanup?.dispose()
    this.themeFaultCleanup = null
  }

  async preventDraftRecovery(fault: 'access' | 'read') {
    await this.page.addInitScript(installDraftStorageFault, {
      storageKey: invoiceDraftStorageKey,
      fault,
    })
  }

  async preventDraftPersistence(fault: 'write' | 'remove') {
    this.draftFaultCleanup = await this.page.evaluateHandle(
      installDraftStorageFault,
      { storageKey: invoiceDraftStorageKey, fault },
    )
  }

  async restoreDraftPersistence() {
    await this.draftFaultCleanup?.evaluate((restore) => restore())
    await this.draftFaultCleanup?.dispose()
    this.draftFaultCleanup = null
  }

  async supplyInvalidDraft(kind: 'malformed' | 'unsupported') {
    await this.page.addInitScript(
      ({ key, value }) => window.sessionStorage.setItem(key, value),
      {
        key: invoiceDraftStorageKey,
        value:
          kind === 'malformed'
            ? '{invalid json'
            : JSON.stringify({ schemaVersion: 999 }),
      },
    )
  }

  /** From the next page load: the Business Profile cannot be read. */
  async preventProfileReads() {
    await this.page.addInitScript(
      interceptDatabaseRequests,
      intercepted(['loadCurrentProfile'], 'fail'),
    )
  }

  /** From the next page load: the Business Profile cannot be saved. */
  async preventProfileWrites() {
    await this.page.addInitScript(
      interceptDatabaseRequests,
      intercepted(['saveProfile'], 'fail'),
    )
  }

  async preventProfilePersistence() {
    this.profileWriteCleanup = await this.page.evaluateHandle(
      interceptDatabaseRequests,
      intercepted(['saveProfile'], 'fail'),
    )
  }

  async restoreProfilePersistence() {
    await this.profileWriteCleanup?.evaluate((restore) => restore())
    await this.profileWriteCleanup?.dispose()
    this.profileWriteCleanup = null
  }

  async preventDatabaseReset() {
    this.databaseResetCleanup = await this.page.evaluateHandle(
      interceptDatabaseRequests,
      intercepted(['reset'], 'fail'),
    )
  }

  async restoreDatabaseReset() {
    await this.databaseResetCleanup?.evaluate((restore) => restore())
    await this.databaseResetCleanup?.dispose()
    this.databaseResetCleanup = null
  }

  /** Delays saving the Business Profile until the returned release is called. */
  async slowDownProfileSaves() {
    const release = await this.page.evaluateHandle(
      interceptDatabaseRequests,
      intercepted(['saveProfile'], 'hold'),
    )
    return async () => {
      await release.evaluate((restore) => restore())
      await release.dispose()
    }
  }

  async preventReleaseNotesWrites() {
    await this.page.addInitScript((storageKey) => {
      const originalSetItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === storageKey) throw new Error('storage unavailable')
        return originalSetItem.call(this, key, value)
      }
    }, releaseNotesStorageKey)
  }
}
