// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  renderAtRoute,
  disposeTestRouters,
} from '../../tests/support/vitest/render'
import { saveBusinessProfile } from '../../tests/support/vitest/business-profile'
import {
  failDatabase,
  resetTestDatabase,
} from '../../tests/support/vitest/database'
import { createBusinessProfileScenario } from '../../tests/scenarios/business-profile'
import { Route } from './index'
import { setLocale } from '@/paraglide/runtime'

const Home = Route.options.component!

beforeEach(() => {
  setLocale('de', { reload: false })
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  window.localStorage.clear()
  resetTestDatabase()
})

afterEach(() => {
  cleanup()
  disposeTestRouters()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Landing Page', () => {
  it('introduces the workflow in English with fictional examples and English number and date conventions', async () => {
    setLocale('en', { reload: false })
    const user = userEvent.setup()
    await renderAtRoute('/', Home)

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Create invoices. Directly in your browser.',
      }),
    ).toBeVisible()
    expect(screen.getByText(/No account required\./)).toBeVisible()
    expect(
      screen.getByRole('region', { name: 'Reuse your business profile' }),
    ).toHaveTextContent('not synchronised between devices')
    expect(
      screen.getByRole('region', { name: 'Enter positions and totals' }),
    ).toHaveTextContent('up to 16 invoice positions')
    expect(
      screen.getByRole('region', { name: 'Download the PDF directly' }),
    ).toHaveTextContent('one A4 page')
    expect(
      screen.getByRole('region', {
        name: 'Keep your draft during the session',
      }),
    ).toHaveTextContent('not an archive')
    expect(
      screen.getByRole('region', { name: 'Back up your data' }),
    ).toHaveTextContent('unencrypted')
    expect(
      screen.getByRole('region', { name: 'Install and work offline' }),
    ).toHaveTextContent('Ready offline')
    const sample = screen.getByRole('figure', {
      name: 'Illustrative invoice with fictional sample data',
    })
    expect(within(sample).getByText('Example Studio')).toBeVisible()
    expect(within(sample).getByText('Flyer design')).toBeVisible()
    expect(within(sample).getByText('12/06/2026')).toBeVisible()
    for (const amount of ['€600.00', '€114.00', '€714.00']) {
      expect(within(sample).getByText(amount)).toBeVisible()
    }
    expect(
      screen.queryByText('Gestaltung eines Flyers'),
    ).not.toBeInTheDocument()
    await user.click(screen.getAllByRole('link', { name: 'Create invoice' })[0])
    expect(
      await screen.findByRole('heading', { name: 'Rechnungsseite geöffnet' }),
    ).toBeVisible()
  })

  it('leads every action to the Invoice page without reading the saved profile', async () => {
    await saveBusinessProfile(createBusinessProfileScenario())
    failDatabase()
    await renderAtRoute('/', Home)

    const actions = screen.getAllByRole('link', { name: 'Rechnung erstellen' })
    expect(actions).toHaveLength(3)
    for (const action of actions)
      expect(action).toHaveAttribute('href', '/invoice')
    expect(screen.queryByText('Nordlicht Catering')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('offers only the entry, the other language and the appearance in its header', async () => {
    await renderAtRoute('/', Home)

    const header = within(screen.getByRole('banner'))
    expect(header.getAllByRole('link').map((link) => link.textContent)).toEqual(
      ['regningen', 'Rechnung erstellen', 'English'],
    )
    expect(header.getByRole('link', { name: 'English' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/en$/),
    )
    expect(header.getAllByRole('button')).toHaveLength(1)
    expect(
      header.getByRole('button', { name: 'Darstellung umschalten' }),
    ).toBeVisible()
  })

  it('keeps the links of the Application out of its footer', async () => {
    await renderAtRoute('/', Home)

    const footer = within(screen.getByRole('contentinfo'))
    expect(footer.getByRole('link', { name: 'regningen' })).toHaveAttribute(
      'href',
      '/',
    )
    expect(footer.getByRole('link', { name: 'Impressum' })).toBeVisible()
    expect(footer.getByRole('link', { name: 'GitHub' })).toBeVisible()
    expect(
      footer.queryByRole('link', { name: 'Rechnungen' }),
    ).not.toBeInTheDocument()
    expect(footer.queryByRole('button')).not.toBeInTheDocument()
  })

  it('explains the six actual capabilities and their limits with a clearly fictional invoice', async () => {
    await renderAtRoute('/', Home)

    const profile = screen.getByRole('region', {
      name: 'Unternehmensprofil wiederverwenden',
    })
    expect(within(profile).getByText(/in diesem Browser/)).toBeVisible()

    const positions = screen.getByRole('region', {
      name: 'Positionen und Summen erfassen',
    })
    expect(within(positions).getByText(/bis zu 16/)).toBeVisible()
    expect(
      within(positions).getByText(/positive Bruttobeträge in Euro/),
    ).toBeVisible()
    expect(within(positions).getByText(/19 % oder 7 %/)).toBeVisible()

    const pdf = screen.getByRole('region', { name: 'PDF direkt herunterladen' })
    expect(within(pdf).getByText(/eine A4-Seite/)).toBeVisible()
    expect(within(pdf).getByText(/begrenztem Platz/)).toBeVisible()

    const draft = screen.getByRole('region', {
      name: 'Entwurf während der Sitzung behalten',
    })
    expect(within(draft).getByText(/aktuellen Tabs/)).toBeVisible()
    expect(within(draft).getByText(/kein Archiv/)).toBeVisible()

    const backup = screen.getByRole('region', {
      name: 'Daten sichern',
    })
    expect(within(backup).getByText(/zuletzt gespeicherte/)).toBeVisible()
    expect(within(backup).getByText(/unverschlüsselt/)).toBeVisible()
    expect(
      within(backup).getByText(/keine Entwürfe, PDFs oder Einstellungen/),
    ).toBeVisible()
    expect(within(backup).getByText(/nach dem Import/)).toBeVisible()

    const offline = screen.getByRole('region', {
      name: 'Installieren und offline nutzen',
    })
    expect(within(offline).getByText(/Online-Vorbereitung/)).toBeVisible()
    expect(within(offline).getByText(/„Offline bereit“/)).toBeVisible()
    expect(within(offline).getByText(/optional/)).toBeVisible()
    expect(
      within(offline).getByText(/hängt von Ihrem Browser ab/),
    ).toBeVisible()

    const sample = screen.getByRole('figure', {
      name: 'Illustrative Rechnung mit fiktiven Beispieldaten',
    })
    expect(within(sample).getByText('600,00 €')).toBeVisible()
    expect(within(sample).getByText('114,00 €')).toBeVisible()
    expect(within(sample).getByText('714,00 €')).toBeVisible()
  })
})
