import { test } from '../support/playwright/vitals'
import { budgets } from '../support/playwright/vitals-budgets'

test('Landing Page', async ({ vitals }) => {
  await vitals.audit({
    path: '/de',
    expectedNoindex: false,
    expectedServiceWorker: false,
    budgets: budgets.home,
    prepare: async ({ page }) => {
      await page.goto('/de')
    },
    verify: async ({ landing }) => {
      await landing.expectIntroduction()
    },
  })
})
