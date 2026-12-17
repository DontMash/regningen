import { expect, test as base } from '@playwright/test'
import type { Page } from '@playwright/test'
import { LandingRobot } from '../../robots/playwright/landing'
import { AppShellRobot } from '../../robots/playwright/app-shell'
import { BusinessProfileRobot } from '../../robots/playwright/business-profile'
import { FooterRobot } from '../../robots/playwright/footer'
import { InvoiceRobot } from '../../robots/playwright/invoice'
import { InvoiceArchiveRobot } from '../../robots/playwright/invoice-archive'
import { InvoicePrintRobot } from '../../robots/playwright/invoice-print'
import { LanguageRobot } from '../../robots/playwright/language'
import { PwaRobot } from '../../robots/playwright/pwa'
import { ReleaseNotesRobot } from '../../robots/playwright/release-notes'
import { ThemeRobot } from '../../robots/playwright/theme'
import { SettingsRobot } from '../../robots/playwright/settings'
import { ArtifactSupport } from './artifacts'
import { BrowserControls } from './browser'
import { LayoutMeasurements } from './layout'
import { RequestObserver } from './requests'
import { ShareMenu } from './share-menu'
import { StorageFaults } from './storage-faults'

export type PlaywrightRobots = {
  landing: LandingRobot
  appShell: AppShellRobot
  businessProfile: BusinessProfileRobot
  footer: FooterRobot
  invoice: InvoiceRobot
  invoiceArchive: InvoiceArchiveRobot
  invoicePrint: InvoicePrintRobot
  language: LanguageRobot
  releaseNotes: ReleaseNotesRobot
  pwa: PwaRobot
  theme: ThemeRobot
  settings: SettingsRobot
}

export type TestFixtures = PlaywrightRobots & {
  harness: BrowserControls
  artifacts: ArtifactSupport
  layout: LayoutMeasurements
  requests: RequestObserver
  shareMenu: ShareMenu
  storageFaults: StorageFaults
  robotsForPage: (page: Page) => PlaywrightRobots
}

export const test = base.extend<TestFixtures>({
  landing: async ({ page }, use) => {
    await use(new LandingRobot(page))
  },
  appShell: async ({ page }, use) => {
    await use(new AppShellRobot(page))
  },
  businessProfile: async ({ page }, use) => {
    await use(new BusinessProfileRobot(page))
  },
  footer: async ({ page }, use) => {
    await use(new FooterRobot(page))
  },
  invoice: async ({ page }, use) => {
    await use(new InvoiceRobot(page))
  },
  invoiceArchive: async ({ page }, use) => {
    await use(new InvoiceArchiveRobot(page))
  },
  invoicePrint: async ({ page }, use) => {
    await use(new InvoicePrintRobot(page))
  },
  language: async ({ page }, use) => {
    await use(new LanguageRobot(page))
  },
  pwa: async ({ page }, use) => {
    await use(new PwaRobot(page))
  },
  releaseNotes: async ({ page }, use) => {
    await use(new ReleaseNotesRobot(page))
  },
  theme: async ({ page }, use) => {
    await use(new ThemeRobot(page))
  },
  settings: async ({ page }, use) => {
    await use(new SettingsRobot(page))
  },
  harness: async ({ page, context }, use) => {
    const harness = new BrowserControls(page, context)
    await use(harness)
    await harness.closeSeparateBrowsers()
  },
  artifacts: async ({ page }, use) => {
    await use(new ArtifactSupport(page))
  },
  layout: async ({ page }, use) => {
    await use(new LayoutMeasurements(page))
  },
  requests: async ({ page }, use) => {
    await use(new RequestObserver(page))
  },
  shareMenu: async ({ page }, use) => {
    await use(new ShareMenu(page))
  },
  storageFaults: async ({ page }, use) => {
    await use(new StorageFaults(page))
  },
  robotsForPage: async ({ page }, use) => {
    await use((robotPage = page) => createRobotsForPage(robotPage))
  },
})

export function createRobotsForPage(page: Page): PlaywrightRobots {
  return {
    landing: new LandingRobot(page),
    appShell: new AppShellRobot(page),
    businessProfile: new BusinessProfileRobot(page),
    footer: new FooterRobot(page),
    invoice: new InvoiceRobot(page),
    invoiceArchive: new InvoiceArchiveRobot(page),
    invoicePrint: new InvoicePrintRobot(page),
    language: new LanguageRobot(page),
    pwa: new PwaRobot(page),
    releaseNotes: new ReleaseNotesRobot(page),
    theme: new ThemeRobot(page),
    settings: new SettingsRobot(page),
  }
}

export { expect }
