import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { expectAccessibleSkeletonLoading } from '../../support/playwright/loading'

export class InvoiceArchiveRobot {
  constructor(private readonly page: Page) {}

  async openArchive() {
    await this.page.goto('/invoices')
  }

  async expectArchiveHeading(locale: 'de' | 'en' = 'de') {
    await expect(
      this.page.getByRole('heading', {
        name: locale === 'de' ? 'Rechnungsarchiv' : 'Invoice archive',
        exact: true,
      }),
    ).toBeVisible()
  }

  /** The list is a skeleton below the heading until the archive loads. */
  async expectListLoadingSkeleton() {
    await this.expectArchiveHeading()
    await expectAccessibleSkeletonLoading(
      this.page,
      'Archiv wird lokal geladen …',
    )
    await expect(this.page.getByRole('table')).toHaveCount(0)
  }

  /** The prepared detail page names no invoice until the record loads. */
  async expectDetailLoadingSkeleton() {
    await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(
      'Rechnung',
    )
    await expectAccessibleSkeletonLoading(
      this.page,
      'Archiv wird lokal geladen …',
    )
  }

  async expectArchivePage(locale: 'de' | 'en' = 'de') {
    await expect(this.page).toHaveURL(
      locale === 'de' ? /\/de\/rechnungen$/ : /\/en\/invoices$/,
    )
    await this.expectArchiveHeading(locale)
  }

  row(number: string): Locator {
    return this.page.getByRole('row').filter({ hasText: number })
  }

  async expectListed(...numbers: string[]) {
    for (const number of numbers) await expect(this.row(number)).toBeVisible()
  }

  async expectIssued(number: string, issued: boolean) {
    const notIssued = this.row(number).getByText(
      /^(Nicht ausgestellt|Not issued)$/,
    )
    await expect(notIssued).toHaveCount(issued ? 0 : 1)
  }

  async expectVersionIssued(issued: boolean) {
    await expect(
      this.page.getByText(
        issued
          ? /^(Ausgestellt am|Issued on) /
          : /^(Nicht ausgestellt|Not issued)$/,
      ),
    ).toBeVisible()
  }

  async expectNotListed(number: string) {
    await expect(this.row(number)).toHaveCount(0)
  }

  async expectEmptyActive(locale: 'de' | 'en' = 'de') {
    await expect(
      this.page.getByText(
        locale === 'de'
          ? 'Noch keine Rechnungen archiviert.'
          : 'No invoices archived yet.',
      ),
    ).toBeVisible()
  }

  async expectEmptyTrash(locale: 'de' | 'en' = 'de') {
    await expect(
      this.page.getByText(
        locale === 'de' ? 'Der Papierkorb ist leer.' : 'The trash is empty.',
      ),
    ).toBeVisible()
  }

  async switchToTrash(locale: 'de' | 'en' = 'de') {
    await this.page
      .getByRole('button', {
        name: locale === 'de' ? 'Papierkorb' : 'Trash',
        exact: true,
      })
      .click()
  }

  async switchToActive(locale: 'de' | 'en' = 'de') {
    await this.page
      .getByRole('button', {
        name: locale === 'de' ? 'Rechnungen' : 'Invoices',
        exact: true,
      })
      .click()
  }

  async downloadLatest(number: string) {
    await this.row(number)
      .getByRole('button', { name: /^(PDF herunterladen|Download PDF)$/ })
      .click()
  }

  async loadIntoEditor(number: string) {
    await this.row(number)
      .getByRole('button', { name: /^(In Editor laden|Load into editor)$/ })
      .click()
  }

  async softDelete(number: string) {
    await this.row(number)
      .getByRole('button', {
        name: /^(In den Papierkorb verschieben|Move to trash)$/,
      })
      .click()
    const dialog = this.page.getByRole('alertdialog')
    await dialog
      .getByRole('button', {
        name: /^(In den Papierkorb verschieben|Move to trash)$/,
      })
      .click()
  }

  async restore(number: string) {
    await this.row(number)
      .getByRole('button', { name: /^(Wiederherstellen|Restore)$/ })
      .click()
    const dialog = this.page.getByRole('alertdialog')
    await dialog
      .getByRole('button', { name: /^(Wiederherstellen|Restore)$/ })
      .click()
  }

  async deletePermanently(number: string) {
    await this.row(number)
      .getByRole('button', { name: /^(Endgültig löschen|Delete permanently)$/ })
      .click()
    await this.page
      .getByRole('alertdialog')
      .getByRole('button', { name: /^(Endgültig löschen|Delete permanently)$/ })
      .click()
  }

  /** A trashed row offers only restoring it or deleting it permanently. */
  async expectOnlyTrashActions(number: string) {
    const row = this.row(number)
    await expect(row.getByRole('button')).toHaveCount(2)
    await expect(
      row.getByRole('button', { name: /^(Wiederherstellen|Restore)$/ }),
    ).toBeVisible()
    await expect(
      row.getByRole('button', {
        name: /^(Endgültig löschen|Delete permanently)$/,
      }),
    ).toBeVisible()
    await expect(row.getByRole('link')).toHaveCount(0)
  }

  async openDetail(number: string) {
    await this.row(number)
      .getByRole('link', { name: /^(Ansehen|View)$/ })
      .click()
  }

  async expectViewAction(number: string) {
    const action = this.row(number).getByRole('link', {
      name: /^(Ansehen|View)$/,
    })
    await expect(action).toBeVisible()
    await expect(action).toHaveAttribute('href', `/de/rechnungen/${number}`)
  }

  async expectDetail(number: string, locale: 'de' | 'en' = 'de') {
    await expect(
      this.page.getByRole('heading', {
        name: locale === 'de' ? `Rechnung ${number}` : `Invoice ${number}`,
        exact: true,
      }),
    ).toBeVisible()
  }

  async expectVersions(...versions: number[]) {
    const headings = this.page.getByText(/^Version \d+$/)
    await expect(headings).toHaveCount(versions.length)
    await expect(headings).toHaveText(versions.map((v) => `Version ${v}`))
  }

  async downloadVersion(version: number) {
    await this.page
      .getByRole('button', {
        name: new RegExp(
          `^(PDF Version ${version} herunterladen|Download PDF version ${version})$`,
        ),
      })
      .click()
  }

  async confirmLoadIntoEditor(number: string) {
    const dialog = this.page.getByRole('alertdialog')
    await expect(
      dialog.getByRole('heading', {
        name: `Rechnung ${number} in den Editor laden?`,
      }),
    ).toBeVisible()
    await dialog
      .getByRole('button', { name: /^(In Editor laden|Load into editor)$/ })
      .click()
  }

  async expectNumberHint(version: number, locale: 'de' | 'en' = 'de') {
    await expect(
      this.page.getByText(
        locale === 'de'
          ? `Diese Nummer existiert bereits als Version ${version}.`
          : `This number already exists as version ${version}.`,
      ),
    ).toBeVisible()
  }

  async expectTrashedNumberDialog(number: string) {
    const dialog = this.page.getByRole('alertdialog')
    await expect(
      dialog.getByRole('heading', {
        name: `Nummer ${number} liegt im Papierkorb`,
      }),
    ).toBeVisible()
    return dialog
  }

  async confirmTrashedNumberRestore() {
    await this.page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Wiederherstellen und erstellen' })
      .click()
  }

  async expectText(text: string) {
    await expect(this.page.getByText(text)).toBeVisible()
  }

  async expectErrorToast(title: string) {
    await expect(this.page.getByRole('heading', { name: title })).toBeVisible()
  }

  async expectArchivedToast(
    kind: 'new' | 'version' | 'unchanged',
    version: number,
  ) {
    const text =
      kind === 'new'
        ? 'Rechnung wurde als Version 1 archiviert.'
        : kind === 'version'
          ? `Rechnung wurde als neue Version ${version} archiviert.`
          : `Diese Rechnung ist bereits als Version ${version} archiviert.`
    await expect(this.page.getByText(text)).toBeVisible()
  }

  async requestInvoiceExport() {
    await this.page
      .getByRole('button', { name: 'Rechnungen exportieren', exact: true })
      .click()
  }

  async importInvoices(file: { name: string; contents: string }) {
    await this.page
      .getByLabel('Rechnungen importieren', { exact: true })
      .setInputFiles({
        name: file.name,
        mimeType: 'application/json',
        buffer: Buffer.from(file.contents),
      })
  }

  /** The import confirmation names these consequences before anything is written. */
  async expectImportReview(texts: string[]) {
    const dialog = this.page.getByRole('alertdialog', {
      name: 'Sicherung importieren?',
      exact: true,
    })
    await expect(dialog).toBeVisible()
    for (const text of texts) await expect(dialog).toContainText(text)
  }

  async confirmImport() {
    await this.page
      .getByRole('alertdialog', { name: 'Sicherung importieren?', exact: true })
      .getByRole('button', { name: 'Importieren', exact: true })
      .click()
  }

  async expectImported(added: number, skipped: number) {
    await expect(
      this.page.getByText(
        `Rechnungen hinzugefügt: ${added}. Übersprungen: ${skipped}.`,
      ),
    ).toBeVisible()
  }
}
