import { test } from '../support/playwright/vitals'
import { budgets } from '../support/playwright/vitals-budgets'

test('general settings in its normal usable state', async ({ vitals }) => {
  await vitals.audit({
    path: '/de/einstellungen',
    expectedNoindex: true,
    expectedServiceWorker: true,
    budgets: budgets.settings,
    prepare: async ({ page, settings }) => {
      await page.goto('/de')
      await page.goto('/de/einstellungen')
      await settings.selectAppearance('Hell')
    },
    verify: async ({ settings }) => {
      await settings.expectGeneralPage()
      await settings.expectAppearance('Hell')
    },
  })
})
