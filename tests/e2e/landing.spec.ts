import { expect, test } from '../support/playwright/playwright'
import { createBusinessProfileScenario } from '../scenarios/business-profile'
import { createInvoiceScenario } from '../scenarios/invoice'
import { PwaDeployment } from '../support/playwright/pwa-deployment'

// Each parallel worker prepares its own real deployment; browser contexts remain isolated.
let deployment: PwaDeployment

test.beforeAll(async () => {
  test.setTimeout(240_000)
  deployment = await PwaDeployment.create({ updates: false })
  await deployment.deploy('a')
})
test.beforeEach(async () => deployment.deploy('a'))
test.afterAll(async () => deployment.dispose())

test('keeps the Landing Page stable until a keyboard action opens the Invoice page', async ({
  harness,
  landing,
  invoice,
}) => {
  await harness.open(`${deployment.baseUrl}/`)
  await landing.expectIntroduction()
  await landing.startInvoiceWithKeyboard()
  await invoice.expectProfileSetupPrompt()
  await landing.expectVisibility(
    'Rechnung schreiben – regningen',
    `${deployment.baseUrl}/de/rechnung`,
  )
})

test('stays free of Application code and data until the visitor enters', async ({
  harness,
  landing,
  invoice,
  pwa,
  requests,
}) => {
  const nothing = { databases: [], offlineCaches: [], serviceWorkers: 0 }
  const applicationCode = requests.observeApplicationCode()
  await harness.open(`${deployment.baseUrl}/de`)
  await landing.expectIntroduction()
  expect(await applicationCode.loaded()).toEqual([])
  await landing.expectUndisturbed()
  expect(await harness.storedByApplication()).toEqual(nothing)

  // Pointing at the link may load code, but must not start anything.
  await landing.pointAtStartInvoice()
  await expect.poll(() => applicationCode.loaded()).toContain('changelog')
  expect(await harness.storedByApplication()).toEqual(nothing)

  await landing.startInvoice()
  await invoice.expectProfileSetupPrompt()
  await pwa.expectOfflineReady()
  expect(await applicationCode.loaded()).toEqual([
    'PDF library',
    'SQLite engine',
    'changelog',
  ])
  const stored = await harness.storedByApplication()
  expect(stored.databases).not.toEqual([])
  expect(stored.offlineCaches).not.toEqual([])
  expect(stored.serviceWorkers).toBe(1)
})

test('uses the saved profile only after explicit entry and clears stale head information across application navigation', async ({
  harness,
  landing,
  appShell,
  businessProfile,
  invoice,
  settings,
  requests,
}) => {
  const observation = requests.observeRequests()
  await harness.open(`${deployment.baseUrl}/settings/profile`)
  const profile = createBusinessProfileScenario({
    businessName: 'Privatbetrieb Nichtveröffentlichen',
    ownerName: 'Geheime Inhaberin',
  })
  await businessProfile.configureBusinessProfile(profile)
  await landing.returnHome()
  await landing.expectIntroduction()
  await landing.expectVisibility(
    'regningen – Rechnungen erstellen und als PDF herunterladen',
    `${deployment.baseUrl}/de`,
    true,
  )
  await landing.startInvoice('final')
  await invoice.expectReady()
  const draft = createInvoiceScenario({
    number: 'PRIVAT-93821',
    recipient: { company: 'Privatempfänger Nichtveröffentlichen' },
    subject: 'Geheimer Entwurf',
    positions: [{ description: 'Vertrauliche Position', amount: '119,00' }],
  })
  await invoice.enterInvoice(draft.input)
  await landing.expectVisibility(
    'Rechnung schreiben – regningen',
    `${deployment.baseUrl}/de/rechnung`,
  )
  await appShell.navigateToSettings()
  await settings.expectGeneralPage()
  await landing.expectVisibility(
    'Einstellungen – regningen',
    `${deployment.baseUrl}/de/einstellungen`,
  )
  await settings.openProfile()
  await landing.expectVisibility(
    'Unternehmensprofil – regningen',
    `${deployment.baseUrl}/de/einstellungen/profil`,
  )
  await landing.returnHome()
  await landing.expectIntroduction()
  await landing.expectVisibility(
    'regningen – Rechnungen erstellen und als PDF herunterladen',
    `${deployment.baseUrl}/de`,
    true,
  )
  const publicInformation = JSON.stringify(await landing.publicInformation())
  for (const value of [
    profile.businessName,
    profile.ownerName,
    draft.input.number,
    draft.input.subject,
    'Privatempfänger Nichtveröffentlichen',
    'Vertrauliche Position',
  ]) {
    expect(publicInformation).not.toContain(value)
    expect(JSON.stringify(observation.snapshot())).not.toContain(value)
    for (const path of ['/sitemap.xml', '/llms.txt', '/robots.txt']) {
      expect(
        await (await fetch(`${deployment.baseUrl}${path}`)).text(),
      ).not.toContain(value)
    }
  }
})

test('asks before unsaved profile changes are left for the Landing Page and discards them instead of pretending they were saved', async ({
  harness,
  landing,
  businessProfile,
  appShell,
  invoice,
}) => {
  await harness.open(`${deployment.baseUrl}/settings/profile`)
  await businessProfile.enterDetails({
    businessName: 'Unvollständiger Beispielbetrieb',
  })
  await landing.returnHome()
  await businessProfile.expectUnsavedChangesWarning()
  await businessProfile.keepUnsavedChanges()
  await appShell.expectProfilePage()
  await landing.returnHome()
  await businessProfile.expectUnsavedChangesWarning()
  await businessProfile.discardUnsavedChanges()
  await landing.expectIntroduction()
  await landing.startInvoice('final')
  await invoice.expectProfileSetupPrompt()
  await appShell.navigateToBusinessProfile()
  await businessProfile.expectFieldValue('businessName', '')
})

test('keeps the Landing Page untouched by unavailable storage, which the Application reports', async ({
  harness,
  landing,
  invoice,
  storageFaults,
}) => {
  await storageFaults.preventProfileReads()
  await harness.open(`${deployment.baseUrl}/`)
  await landing.expectIntroduction()
  await landing.expectUndisturbed()
  await landing.startInvoice()
  await invoice.expectProfileUnavailable()
})

test('keeps the introduction readable in light and dark narrow layouts and honors reduced motion', async ({
  harness,
  landing,
  layout,
  theme,
  appShell,
}) => {
  await harness.setViewport(320, 720)
  await harness.useReducedMotion('reduce')
  await harness.open(`${deployment.baseUrl}/`)
  for (const appearance of ['light', 'dark'] as const) {
    await harness.useSystemTheme(appearance)
    await theme.expectResolvedTheme(appearance)
    await landing.expectIntroduction()
    await landing.expectCompactHeader()
    expect(await layout.documentOverflows()).toBe(false)
  }
  await appShell.expectSmoothScrollBehavior('auto')
})

test('retains a foreign deployment’s exclusion policy through hydration and client navigation', async ({
  harness,
  landing,
  invoice,
}) => {
  await deployment.deploy('a', { ORIGIN: 'https://regningen.soren.codes' })
  await harness.open(`${deployment.baseUrl}/`)
  await landing.expectIntroduction()
  await landing.expectVisibility(
    'regningen – Rechnungen erstellen und als PDF herunterladen',
    'https://regningen.soren.codes/de',
  )
  await landing.startInvoice()
  await invoice.expectProfileSetupPrompt()
  await landing.expectVisibility(
    'Rechnung schreiben – regningen',
    'https://regningen.soren.codes/de/rechnung',
  )
  await landing.returnHome()
  await landing.expectVisibility(
    'regningen – Rechnungen erstellen und als PDF herunterladen',
    'https://regningen.soren.codes/de',
  )
})
