import type { Page } from '@playwright/test'

/** What the emulated share menu does with the next share request. */
export type ShareBehavior = 'share' | 'dismiss' | 'reject-without-tap'

export type SharedFile = { name: string; type: string; bytes: Uint8Array }

type ShareRecord = {
  keys: string[]
  files: Array<{ name: string; type: string; bytes: number[] }>
}

type ShareMenuWindow = Window & {
  __shareRequests: ShareRecord[]
  __shareBehaviors: ShareBehavior[]
}

/**
 * Emulates the device's native share menu, which headless browsers do not
 * provide. Every share request is recorded so specs can read the shared PDF.
 * Combine with a mobile device profile: Print is offered only on mobile devices.
 */
export class ShareMenu {
  constructor(private readonly page: Page) {}

  async emulate() {
    await this.page.addInitScript(() => {
      const target = window as unknown as ShareMenuWindow
      target.__shareRequests = []
      target.__shareBehaviors = []
      Object.defineProperty(navigator, 'canShare', {
        configurable: true,
        value: (data: ShareData) =>
          (data.files ?? []).every((file) => file.type === 'application/pdf'),
      })
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data: ShareData) => {
          const files = await Promise.all(
            (data.files ?? []).map(async (file) => ({
              name: file.name,
              type: file.type,
              bytes: [...new Uint8Array(await file.arrayBuffer())],
            })),
          )
          target.__shareRequests.push({ keys: Object.keys(data), files })
          const behavior = target.__shareBehaviors.shift() ?? 'share'
          if (behavior === 'dismiss')
            throw new DOMException('Share canceled', 'AbortError')
          if (behavior === 'reject-without-tap')
            throw new DOMException('No recent tap', 'NotAllowedError')
        },
      })
    })
  }

  /** Queues what the share menu does next; unqueued requests are shared. */
  async nextShare(behavior: ShareBehavior) {
    await this.page.evaluate((next) => {
      ;(window as unknown as ShareMenuWindow).__shareBehaviors.push(next)
    }, behavior)
  }

  /** Share requests made by the current document, in order. */
  async requests(): Promise<Array<{ keys: string[]; files: SharedFile[] }>> {
    const records = await this.page.evaluate(
      () => (window as unknown as ShareMenuWindow).__shareRequests,
    )
    return records.map(({ keys, files }) => ({
      keys,
      files: files.map((file) => ({
        ...file,
        bytes: new Uint8Array(file.bytes),
      })),
    }))
  }
}
