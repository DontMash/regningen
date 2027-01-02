import type { BrowserContext, CDPSession, Page } from '@playwright/test'

/**
 * The server sends pages whose controls do nothing until the scripts have
 * attached to them. The theme switch in every header stays disabled until then.
 */
async function waitUntilInteractive(page: Page) {
  await page
    .locator('header#top:not(:has(button:disabled))')
    .waitFor({ state: 'attached', timeout: 30_000 })
}

export class BrowserControls {
  private readonly frozenPages = new Map<Page, CDPSession>()
  private readonly separateContexts: BrowserContext[] = []

  constructor(
    private readonly page: Page,
    private readonly context: BrowserContext,
  ) {}

  async open(path: string) {
    await this.page.goto(path)
    await waitUntilInteractive(this.page)
  }

  /** What the server sends, for browsers that run no scripts. */
  async openWithoutScripts(path: string) {
    await this.page.goto(path)
  }

  /**
   * An existing user, who confirmed a release before the running one. The
   * interface cannot create this state: it only ever confirms the running one.
   */
  async arriveWithEarlierRelease() {
    await this.context.addInitScript(() => {
      const key = 'regningen.release-notes.acknowledged-versions'
      try {
        if (localStorage.getItem(key) === null)
          localStorage.setItem(key, '["1.0.0"]')
      } catch {
        // Documents without storage access, such as about:blank.
      }
    })
  }

  /**
   * Collects which of the texts the page shows from now on, even briefly.
   * Ends when the page loads another document.
   */
  async observeShownTexts(page: Page, texts: string[]) {
    await page.evaluate((watched) => {
      const shown = new Set<string>()
      const collect = () => {
        const fields = Array.from(
          document.querySelectorAll('input, textarea'),
          (field) => (field as HTMLInputElement).value,
        )
        const content = [document.body.innerText, ...fields].join('\n')
        for (const text of watched) if (content.includes(text)) shown.add(text)
      }
      new MutationObserver(collect).observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
      })
      Object.assign(window, {
        __shownTexts: () => {
          collect()
          return [...shown]
        },
      })
    }, texts)
    return () =>
      page.evaluate(() =>
        (
          window as unknown as Window & { __shownTexts: () => string[] }
        ).__shownTexts(),
      )
  }

  async openNegotiated(path: string) {
    await this.page.goto(path)
    await waitUntilInteractive(this.page)
  }

  async reload() {
    await this.page.reload()
    await waitUntilInteractive(this.page)
  }

  async observePageErrors() {
    const errors: string[] = []
    this.page.on('pageerror', (error) => errors.push(error.message))
    this.page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await this.page.exposeBinding(
      '__observeWindowError',
      (_source, message: string) => {
        errors.push(message)
      },
    )
    // Native layout errors do not necessarily emit Playwright's pageerror event.
    await this.page.addInitScript(() => {
      window.addEventListener('error', (event) => {
        const report = (
          window as unknown as Window & {
            __observeWindowError: (message: string) => Promise<void>
          }
        ).__observeWindowError
        void report(event.message)
      })
    })
    return errors
  }

  async cancelReloadAtUnsavedWarning() {
    const warning = this.page.waitForEvent('dialog')
    const reload = this.page.evaluate(() => window.location.reload())
    const dialog = await warning
    const type = dialog.type()
    await dialog.dismiss()
    await reload
    return type
  }

  async goBack() {
    await this.page.evaluate(() => window.history.back())
  }

  async goForward() {
    await this.page.evaluate(() => window.history.forward())
  }

  async setViewport(width: number, height: number) {
    await this.page.setViewportSize({ width, height })
  }

  async scrollPageBy(pixels: number) {
    const viewport = this.page.viewportSize()!
    await this.page.mouse.move(8, viewport.height / 2)
    await this.page.mouse.wheel(0, pixels)
    // Wheel delivery is asynchronous; allow its rendering frames to complete.
    await this.page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          )
        }),
    )
  }

  async useSystemTheme(colorScheme: 'light' | 'dark') {
    await this.page.emulateMedia({ colorScheme })
  }

  async useReducedMotion(reducedMotion: 'reduce' | 'no-preference') {
    await this.page.emulateMedia({ reducedMotion })
  }

  async waitForFonts() {
    await this.page.evaluate(() => document.fonts.ready)
  }

  async suspendPage(page: Page) {
    const session = await this.context.newCDPSession(page)
    await session.send('Page.setWebLifecycleState', { state: 'frozen' })
    this.frozenPages.set(page, session)
  }

  async resumePage(page: Page) {
    const session = this.frozenPages.get(page)
    if (!session) throw new Error('The page was not suspended.')
    await session.send('Page.setWebLifecycleState', { state: 'active' })
    await session.detach()
    this.frozenPages.delete(page)
    await page.bringToFront()
    try {
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    } catch (error) {
      // A resumed page may react to what it missed by loading a new document
      // before the event arrives.
      if (!String(error).includes('Execution context was destroyed'))
        throw error
    }
  }

  /** What a visit left in this browser, apart from cookies and preferences. */
  async storedByApplication() {
    return this.page.evaluate(async () => {
      const files: string[] = []
      for await (const name of (
        (await navigator.storage.getDirectory()) as unknown as {
          keys: () => AsyncIterable<string>
        }
      ).keys())
        files.push(name)
      return {
        databases: [
          ...files,
          ...(await indexedDB.databases()).map(({ name }) => name),
        ],
        offlineCaches: await caches.keys(),
        serviceWorkers: (await navigator.serviceWorker.getRegistrations())
          .length,
      }
    })
  }

  async createUnrelatedOriginData() {
    await this.page.evaluate(async () => {
      localStorage.setItem('unrelated.settings-test', 'unrelated local data')
      sessionStorage.setItem(
        'unrelated.settings-test',
        'unrelated session data',
      )
      const cache = await caches.open('unrelated-settings-test-cache')
      await cache.put(
        '/unrelated-settings-resource',
        new Response('unrelated cached data'),
      )
    })
  }

  async unrelatedOriginData() {
    return this.page.evaluate(async () => ({
      local: localStorage.getItem('unrelated.settings-test'),
      session: sessionStorage.getItem('unrelated.settings-test'),
      cached: await (
        await caches.match('/unrelated-settings-resource')
      )?.text(),
    }))
  }

  async openAdditionalNegotiatedPage(path: string) {
    const page = await this.context.newPage()
    await page.goto(path)
    await waitUntilInteractive(page)
    return page
  }

  /** Call it before the action that makes another page load a new document. */
  async nextDocument(page: Page) {
    await page.waitForEvent('framenavigated', {
      predicate: (frame) => frame === page.mainFrame(),
      timeout: 30_000,
    })
    await waitUntilInteractive(page)
  }

  async openAdditionalPage(path?: string) {
    const page = await this.context.newPage()
    if (path) {
      await page.goto(path)
      await waitUntilInteractive(page)
    }
    return page
  }

  /** A page in a separate browser profile that shares no storage with this test's page. */
  async openSeparateBrowserPage(path: string) {
    const browser = this.context.browser()
    if (!browser) throw new Error('A separate browser profile needs a browser.')
    const context = await browser.newContext({
      baseURL: new URL(this.page.url()).origin,
      locale: 'de-DE',
    })
    this.separateContexts.push(context)
    const page = await context.newPage()
    await page.goto(path)
    await waitUntilInteractive(page)
    return page
  }

  async closeSeparateBrowsers() {
    await Promise.all(this.separateContexts.map((context) => context.close()))
  }
}
