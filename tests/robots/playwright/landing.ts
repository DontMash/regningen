import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

export class LandingRobot {
  constructor(private readonly page: Page) {}

  private actions(locale: 'de' | 'en' = 'de') {
    return this.page.getByRole('main').getByRole('link', {
      name: locale === 'de' ? 'Rechnung erstellen' : 'Create invoice',
      exact: true,
    })
  }

  private header() {
    return this.page.getByRole('banner')
  }

  async expectIntroduction(locale: 'de' | 'en' = 'de') {
    await expect(this.page).toHaveURL(
      locale === 'de' ? /\/de(#\w+)?$/ : /\/en(#\w+)?$/,
    )
    // The dual call to action is the page-ready wait; headline copy lives in
    // the message catalogs and is not re-asserted here.
    await expect(this.actions(locale)).toHaveCount(2)
    await expect(this.actions(locale).first()).toBeVisible()
  }

  /** Nothing covers the page or reports a problem to its visitor. */
  async expectUndisturbed() {
    await expect(this.page.getByRole('dialog')).toHaveCount(0)
    await expect(this.page.getByRole('alertdialog')).toHaveCount(0)
    await expect(this.page.getByRole('alert')).toHaveCount(0)
  }

  async expectCompactHeader() {
    await expect(this.header().getByRole('link')).toHaveText([
      'regningen',
      'Rechnung erstellen',
      'English',
    ])
    for (const link of await this.header().getByRole('link').all())
      await expect(link).toBeInViewport({ ratio: 1 })
    await expect(this.header().getByRole('button')).toHaveAccessibleName(
      'Darstellung umschalten',
    )
  }

  async startInvoice(
    position: 'header' | 'hero' | 'final' = 'hero',
    locale: 'de' | 'en' = 'de',
  ) {
    if (position === 'header')
      return this.header()
        .getByRole('link', {
          name: locale === 'de' ? 'Rechnung erstellen' : 'Create invoice',
          exact: true,
        })
        .click()
    const actions = this.actions(locale)
    await (position === 'hero' ? actions.first() : actions.last()).click()
  }

  async pointAtStartInvoice() {
    await this.actions().first().hover()
  }

  async startInvoiceWithKeyboard() {
    const action = this.actions().first()
    await action.focus()
    await expect(action).toBeFocused()
    await action.press('Enter')
  }

  /** From the Application, whose logo leads to the Invoice page instead. */
  async returnHome() {
    await this.page
      .getByRole('contentinfo')
      .getByRole('link', { name: /^(Über regningen|About regningen)$/ })
      .click()
  }

  async expectLanguage(locale: 'de' | 'en') {
    await expect(this.page.locator('html')).toHaveAttribute('lang', locale)
    await expect(
      this.header().getByRole('link', {
        name: locale === 'de' ? 'English' : 'Deutsch',
        exact: true,
      }),
    ).toBeVisible()
  }

  async switchLanguage(locale: 'de' | 'en') {
    await this.header()
      .getByRole('link', {
        name: locale === 'de' ? 'Deutsch' : 'English',
        exact: true,
      })
      .click()
  }

  async expectVisibility(title: string, canonical: string, indexable = false) {
    await expect(this.page).toHaveTitle(title)
    await expect(this.page.locator('head link[rel="canonical"]')).toHaveCount(1)
    await expect(
      this.page.locator('head link[rel="canonical"]'),
    ).toHaveAttribute('href', canonical)
    await expect(this.page.locator('head meta[name="robots"]')).toHaveCount(1)
    await expect(this.page.locator('head meta[name="robots"]')).toHaveAttribute(
      'content',
      indexable ? 'index, follow' : 'noindex, follow',
    )
    await expect(
      this.page.locator('head meta[property="og:title"]'),
    ).toHaveAttribute('content', title)
    await expect(
      this.page.locator('head meta[name="twitter:title"]'),
    ).toHaveAttribute('content', title)
    await expect(this.page.locator('head link[rel="alternate"]')).toHaveCount(
      indexable ? 3 : 0,
    )
    await expect(
      this.page.locator('head script[type="application/ld+json"]'),
    ).toHaveCount(indexable ? 1 : 0)
  }

  async publicInformation() {
    return {
      head: await this.page.locator('head').innerHTML(),
      illustration: await this.page
        .getByRole('main')
        .locator('figure')
        .allTextContents(),
    }
  }
}
