import type { Page } from '@playwright/test'

/** Must match `src/features/invoicing/database/browser-connection.ts`. */
const LOCK_NAME = 'regningen-database'
const DIRECTORY = '/regningen-database'
const DATABASE_FILE = '/regningen.sqlite3'

/**
 * Puts the browser's database into states other tabs or app versions cause.
 * Uses the development server's copy of SQLite.
 */
export class DatabaseControls {
  constructor(private readonly page: Page) {}

  /**
   * Holds the database as a tab in the middle of a transaction would, until
   * this page closes.
   */
  async occupyAsWritingTab() {
    await this.page.evaluate(
      (lock) =>
        new Promise<void>((held) => {
          void navigator.locks.request(lock, () => {
            held()
            return new Promise(() => {})
          })
        }),
      LOCK_NAME,
    )
  }

  /** Raises the schema version, as a newer app version's migration would. */
  async upgradeAsNewerAppVersion() {
    const sqliteModule = new URL(
      '/node_modules/@sqlite.org/sqlite-wasm/dist/index.mjs',
      this.page.url(),
    ).href
    await this.page.evaluate(
      async ({ sqlite, lock, directory, file }) => {
        const script = `
          import sqlite3InitModule from ${JSON.stringify(sqlite)}
          await navigator.locks.request(${JSON.stringify(lock)}, async () => {
            const sqlite3 = await sqlite3InitModule()
            let pool
            for (let attempt = 0; !pool; attempt++) {
              try {
                pool = await sqlite3.installOpfsSAHPoolVfs({
                  directory: ${JSON.stringify(directory)},
                })
              } catch (error) {
                if (attempt > 100) throw error
                await new Promise((resolve) => setTimeout(resolve, 20))
              }
            }
            const database = new pool.OpfsSAHPoolDb(${JSON.stringify(file)})
            const version = database.selectValue('pragma user_version')
            database.exec('pragma user_version = ' + (version + 1))
            database.close()
            pool.pauseVfs()
          })
          postMessage('upgraded')
        `
        const worker = new Worker(
          URL.createObjectURL(new Blob([script], { type: 'text/javascript' })),
          { type: 'module' },
        )
        try {
          await new Promise((resolve, reject) => {
            worker.addEventListener('message', resolve)
            worker.addEventListener('error', (event) =>
              reject(new Error(event.message || 'Upgrade worker failed.')),
            )
          })
        } finally {
          worker.terminate()
        }
      },
      {
        sqlite: sqliteModule,
        lock: LOCK_NAME,
        directory: DIRECTORY,
        file: DATABASE_FILE,
      },
    )
  }
}
