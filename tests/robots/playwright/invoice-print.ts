import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

/** Print on mobile devices: the PDF dialogs and the archive's Print actions, in German. */
export class InvoicePrintRobot {
  constructor(private readonly page: Page) {}

  private dialog(name: string | RegExp): Locator {
    return this.page.getByRole('alertdialog', { name })
  }

  /** Create on a mobile device opens this dialog instead of downloading. */
  async expectCreatedDialog(number: string) {
    await expect(this.dialog(`Rechnung ${number} erstellt`)).toBeVisible()
  }

  async printFromDialog() {
    await this.dialog(/ erstellt$|^PDF bereit$/)
      .getByRole('button', { name: 'Drucken', exact: true })
      .click()
  }

  async downloadFromDialog() {
    await this.dialog(/ erstellt$|^PDF bereit$/)
      .getByRole('button', { name: 'PDF herunterladen', exact: true })
      .click()
  }

  async closeDialog() {
    const dialog = this.page.getByRole('alertdialog')
    await dialog.getByRole('button', { name: 'Schließen', exact: true }).click()
    await expect(dialog).toHaveCount(0)
  }

  /** Shown when the share menu refused a tap that had to wait for rendering. */
  async expectPdfReadyDialog() {
    await expect(this.dialog('PDF bereit')).toBeVisible()
  }

  async printLatest(number: string) {
    await this.page
      .getByRole('row')
      .filter({ hasText: number })
      .getByRole('button', { name: 'Drucken', exact: true })
      .click()
  }

  async printVersion(version: number) {
    await this.page
      .getByRole('button', { name: `PDF Version ${version} drucken` })
      .click()
  }
}
