import { expect } from '@playwright/test'
import type { Page, Request } from '@playwright/test'

export type ObservedRequest = {
  url: string
  method: string
  body: string | null
}

/**
 * Recognizes the Application's heavy parts by their content: file names change
 * with every build and would not show code that was moved into another file.
 */
const applicationCode = {
  'PDF library': '%PDF-',
  'SQLite engine': 'sqlite3',
  changelog: 'github.com/DontMash/regningen/commit/',
}

export type ApplicationCode = keyof typeof applicationCode

export class RequestObserver {
  constructor(private readonly page: Page) {}

  /** Watches which parts of the Application the page's scripts bring along. */
  observeApplicationCode() {
    const scripts: Promise<string>[] = []
    this.page.on('response', (response) => {
      if (/javascript/.test(response.headers()['content-type'] ?? ''))
        scripts.push(response.text())
    })
    return {
      loaded: async () => {
        await this.page.waitForLoadState('networkidle')
        const contents = await Promise.all(scripts)
        expect(contents.length).toBeGreaterThan(0)
        return (Object.keys(applicationCode) as ApplicationCode[]).filter(
          (part) =>
            contents.some((content) => content.includes(applicationCode[part])),
        )
      },
    }
  }

  observeRequests() {
    const observed: ObservedRequest[] = []
    const record = (request: Request) => {
      observed.push({
        url: request.url(),
        method: request.method(),
        body: request.postData(),
      })
    }
    this.page.on('request', record)

    return {
      snapshot: () => observed.map((request) => ({ ...request })),
    }
  }
}
