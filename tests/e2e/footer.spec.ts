import { expect, test } from '../support/playwright/playwright'

test('shows footer branding and feature destinations', async ({
  footer,
  harness,
}) => {
  await harness.open('/settings/profile')
  await footer.expectFooterDestinations()
})

for (const locale of ['de', 'en'] as const) {
  test(`offers the project source in a safe new tab from the ${locale} footer`, async ({
    footer,
    harness,
  }) => {
    await harness.open(
      locale === 'de' ? '/de/einstellungen/profil' : '/en/settings/profile',
    )
    await footer.expectProjectSourceLink()
  })
}

test('links the footer attribution to soren in a new tab', async ({
  footer,
  harness,
}) => {
  await harness.open('/settings/profile')
  await footer.expectAuthorAttribution()
})

test('keeps the footer below the first screen on short pages', async ({
  appShell,
  footer,
  harness,
  layout,
}) => {
  for (const width of [375, 1280]) {
    await harness.setViewport(width, 800)
    await harness.open('/de/not-a-route')
    await appShell.expectUnknownRoute()
    expect(await layout.mainContentHeight()).toBeGreaterThanOrEqual(800)
    await footer.expectFooterBelowViewport()
  }
})

test('returns to the header through the keyboard-accessible footer link', async ({
  footer,
  harness,
  layout,
}) => {
  await harness.open('/settings/profile')
  await footer.scrollToBackToTopLink()
  const scrollBefore = await layout.pageScrollPosition()
  await footer.activateBackToTopWithKeyboard()
  expect(scrollBefore).toBeGreaterThan(0)
  await footer.expectBackToTopFragment()
  await expect.poll(() => layout.pageScrollPosition()).toBe(0)
})
