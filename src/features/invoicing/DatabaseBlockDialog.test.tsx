// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BusinessProfilePage from './BusinessProfilePage'
import DatabaseBlockDialog from './DatabaseBlockDialog'
import { businessProfileStorageStatus } from './business-profile-storage-status'
import { BusinessProfileRobot } from '../../../tests/robots/vitest/business-profile'
import { createBusinessProfileScenario } from '../../../tests/scenarios/business-profile'
import {
  changeTestDatabase,
  resetTestDatabase,
} from '../../../tests/support/vitest/database'
import { saveBusinessProfile } from '../../../tests/support/vitest/business-profile'
import {
  disposeTestRouters,
  renderAtRoute,
} from '../../../tests/support/vitest/render'
import { setLocale } from '@/paraglide/runtime'

function ProfilePageInShell() {
  return (
    <>
      <DatabaseBlockDialog />
      <BusinessProfilePage />
    </>
  )
}

beforeEach(async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  localStorage.clear()
  setLocale('de', { reload: false })
  resetTestDatabase()
  businessProfileStorageStatus.setState(() => ({ error: null }))
  await saveBusinessProfile(createBusinessProfileScenario())
})

afterEach(() => {
  cleanup()
  disposeTestRouters()
  vi.restoreAllMocks()
})

describe('a tab that must stop using the database', () => {
  it('asks to reload instead of reporting a failed save once a newer app version changed the database', async () => {
    const user = userEvent.setup()
    const businessProfile = new BusinessProfileRobot(user)
    await renderAtRoute('/settings/profile', ProfilePageInShell)
    await businessProfile.expectReady()
    await changeTestDatabase('pragma user_version = 99')

    await businessProfile.enterProfile({ businessName: 'Nicht gespeichert' })
    await businessProfile.save()

    const dialog = await screen.findByRole('alertdialog', {
      name: 'Seite neu laden',
    })
    expect(
      within(dialog).getByText(/Dieser Tab liest und speichert nichts/),
    ).toBeVisible()
    await user.keyboard('{Escape}')
    expect(dialog).toBeVisible()
    expect(
      within(dialog).getByRole('button', { name: 'Neu laden' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('alertdialog', {
        name: 'Profil konnte nicht gespeichert werden',
      }),
    ).not.toBeInTheDocument()
  })

  it('explains a failed upgrade of the local data', async () => {
    resetTestDatabase()
    await changeTestDatabase('create table invoice (number text)')
    await renderAtRoute('/settings/profile', ProfilePageInShell)

    const dialog = await screen.findByRole('alertdialog', {
      name: 'Lokale Daten nicht verfügbar',
    })
    expect(
      within(dialog).getByRole('button', { name: 'Neu laden' }),
    ).toBeVisible()
  })
})
