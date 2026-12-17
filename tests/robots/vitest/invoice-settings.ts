import { screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { expect } from 'vitest'

/** Invoice settings: Invoice Language and the Invoice Archive Backup, in German. */
export class InvoiceSettingsRobot {
  constructor(private readonly user: UserEvent) {}

  private invoiceLanguage() {
    return screen.getByRole('combobox', { name: 'Rechnungssprache' })
  }

  async chooseInvoiceLanguage(
    option: 'Oberflächensprache folgen' | 'Deutsch' | 'English',
  ) {
    await this.user.click(this.invoiceLanguage())
    await this.user.click(await screen.findByRole('option', { name: option }))
  }

  async expectInvoiceLanguage(
    option: 'Oberflächensprache folgen' | 'Deutsch' | 'English',
  ) {
    await waitFor(() =>
      expect(this.invoiceLanguage()).toHaveTextContent(option),
    )
  }

  /** The invoice export is offered only while the archive or the trash holds invoices. */
  async expectInvoiceExportAvailable(available: boolean) {
    const button = await screen.findByRole('button', {
      name: 'Rechnungen exportieren',
    })
    await waitFor(() =>
      available ? expect(button).toBeEnabled() : expect(button).toBeDisabled(),
    )
  }

  async exportInvoices() {
    await this.user.click(
      screen.getByRole('button', { name: 'Rechnungen exportieren' }),
    )
  }

  async importInvoices(file: File) {
    await this.user.upload(
      await screen.findByLabelText('Rechnungen importieren'),
      file,
    )
  }

  async expectMessage(message: string | RegExp) {
    expect(await screen.findByText(message)).toBeInTheDocument()
  }

  /** The import confirmation lists these consequences before anything is written. */
  async expectImportReview(title: string, texts: Array<string | RegExp>) {
    const dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByRole('heading', { name: title }),
    ).toBeInTheDocument()
    for (const text of texts) expect(dialog).toHaveTextContent(text)
  }

  expectNoImportReview() {
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  }

  async confirmImport() {
    const dialog = await screen.findByRole('alertdialog')
    await this.user.click(
      within(dialog).getByRole('button', { name: 'Importieren' }),
    )
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    )
  }

  async cancelImport() {
    const dialog = await screen.findByRole('alertdialog')
    await this.user.click(
      within(dialog).getByRole('button', { name: 'Abbrechen' }),
    )
  }
}
