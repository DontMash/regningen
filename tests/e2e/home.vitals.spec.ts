import { test } from '../support/playwright/vitals'
import { budgets } from '../support/playwright/vitals-budgets'

test('Landing Page', async ({ vitals }) => {
  await vitals.audit({
    path: '/de',
    expectedNoindex: false,
    budgets: budgets.home,
    prepare: async ({ page, settings }) => {
      await page.goto('/de')
      await page.goto('/de/einstellungen')
      await settings.selectAppearance('Hell')
    },
    verify: async ({ landing }) => {
      await landing.expectIntroduction()
    },
  })
})
