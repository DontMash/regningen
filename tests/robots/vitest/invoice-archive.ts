import { screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { expect } from 'vitest'
import { expectAccessibleSkeletonLoading } from '../../support/vitest/loading'

type RowAction = 'trash' | 'restore' | 'delete' | 'download' | 'print' | 'load'

const rowActionLabels: Record<RowAction, string> = {
  trash: 'In den Papierkorb verschieben',
  restore: 'Wiederherstellen',
  delete: 'Endgültig löschen',
  download: 'PDF herunterladen',
  print: 'Drucken',
  load: 'In Editor laden',
}

/** Archive list and invoice detail pages, in German. */
export class InvoiceArchiveRobot {
  constructor(private readonly user: UserEvent) {}

  private row(number: string) {
    const row = screen
      .getAllByRole('row')
      .find((candidate) => within(candidate).queryByText(number) !== null)
    if (!row) throw new Error(`No archive row for invoice ${number}`)
    return row
  }

  private async listedRow(number: string) {
    await screen.findByText(number)
    return this.row(number)
  }

  /** The list area shows a skeleton while the heading and view toggle stay usable. */
  expectListLoading() {
    expectAccessibleSkeletonLoading('Archiv wird lokal geladen …')
    expect(
      screen.getByRole('heading', { name: 'Rechnungsarchiv' }),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Papierkorb' })).toBeEnabled()
  }

  async expectListReady() {
    expect(
      await screen.findByRole('heading', { name: 'Rechnungsarchiv' }),
    ).toBeInTheDocument()
  }

  /** Numbers of the listed invoices, top to bottom. */
  async expectListedInOrder(numbers: string[]) {
    await waitFor(() => {
      const rows = screen.getAllByRole('row').slice(1)
      expect(rows).toHaveLength(numbers.length)
      rows.forEach((row, index) =>
        expect(row).toHaveTextContent(numbers[index]),
      )
    })
  }

  async expectRowShows(number: string, texts: string[]) {
    const row = await this.listedRow(number)
    for (const text of texts) expect(row).toHaveTextContent(text)
  }

  async expectViewLink(number: string, href: string) {
    const row = await this.listedRow(number)
    expect(within(row).getByRole('link', { name: 'Ansehen' })).toHaveAttribute(
      'href',
      href,
    )
  }

  /** Accessible names of the row's buttons; trash rows offer no links. */
  async expectOnlyRowActions(number: string, actions: RowAction[]) {
    const row = await this.listedRow(number)
    expect(
      within(row)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(actions.map((action) => rowActionLabels[action]))
    expect(within(row).queryAllByRole('link')).toEqual([])
  }

  async expectIssued(number: string, issued: boolean) {
    await waitFor(async () => {
      const row = await this.listedRow(number)
      if (issued) expect(row).not.toHaveTextContent('Nicht ausgestellt')
      else expect(row).toHaveTextContent('Nicht ausgestellt')
    })
  }

  async requestRowAction(number: string, action: RowAction) {
    const row = await this.listedRow(number)
    await this.user.click(
      within(row).getByRole('button', { name: rowActionLabels[action] }),
    )
  }

  async expectConfirmation(title: string) {
    const dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByRole('heading', { name: title }),
    ).toBeInTheDocument()
  }

  async confirm(action: Exclude<RowAction, 'download' | 'print'>) {
    const dialog = await screen.findByRole('alertdialog')
    await this.user.click(
      within(dialog).getByRole('button', { name: rowActionLabels[action] }),
    )
  }

  async showTrash() {
    await this.user.click(screen.getByRole('button', { name: 'Papierkorb' }))
  }

  async showInvoices() {
    await this.user.click(screen.getByRole('button', { name: 'Rechnungen' }))
  }

  /** Loading into the editor navigates to the editor route. */
  async expectEditorOpened() {
    expect(
      await screen.findByRole('heading', { name: 'Rechnungsseite geöffnet' }),
    ).toBeInTheDocument()
  }

  async expectMessage(message: string | RegExp) {
    expect(await screen.findByText(message)).toBeInTheDocument()
  }

  /** Version cards are replaced by a skeleton under the page heading. */
  expectDetailLoading(heading: string) {
    expectAccessibleSkeletonLoading('Archiv wird lokal geladen …')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(heading)
  }

  async expectDetailReady(number: string) {
    expect(
      await screen.findByRole('heading', { name: `Rechnung ${number}` }),
    ).toBeInTheDocument()
  }

  expectBackToArchiveLink() {
    const back = screen.getByRole('link', { name: 'Zurück zum Archiv' })
    expect(back).toHaveAttribute('href', '/invoices')
    expect(back).toHaveTextContent('')
  }

  /** Version cards, newest first. */
  async expectVersions(versions: number[]) {
    const cards = await screen.findAllByText(/^Version \d+$/)
    expect(cards.map((card) => card.textContent)).toEqual(
      versions.map((version) => `Version ${version}`),
    )
  }

  async expectVersionDetails(count: number) {
    expect(screen.getAllByText(/SHA-256: [0-9a-f]{12}/)).toHaveLength(count)
    expect(await screen.findAllByText(/Profil: /)).toHaveLength(count)
  }

  async expectNotIssuedVersions(count: number) {
    await waitFor(() =>
      expect(screen.queryAllByText('Nicht ausgestellt')).toHaveLength(count),
    )
  }

  /** Print appears only on mobile devices that can share files. */
  async expectNoPrintAction(number: string) {
    const row = await this.listedRow(number)
    expect(
      within(row).queryByRole('button', { name: rowActionLabels.print }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /^PDF Version \d+ drucken$/ }),
    ).not.toBeInTheDocument()
  }

  /** Shown when the share menu needed a fresh tap after rendering. */
  async expectPdfReadyDialog() {
    const dialog = await screen.findByRole('alertdialog', {
      name: 'PDF bereit',
    })
    expect(dialog).toHaveAccessibleDescription(
      'Das PDF ist bereit zum Drucken oder Herunterladen.',
    )
  }

  async printFromReadyDialog() {
    await this.user.click(
      within(screen.getByRole('alertdialog', { name: 'PDF bereit' })).getByRole(
        'button',
        { name: 'Drucken' },
      ),
    )
  }

  async printVersion(version: number) {
    await this.user.click(
      await screen.findByRole('button', {
        name: `PDF Version ${version} drucken`,
      }),
    )
  }

  async downloadVersion(version: number) {
    await this.user.click(
      screen.getByRole('button', {
        name: `PDF Version ${version} herunterladen`,
      }),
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
      screen.getByLabelText('Rechnungen importieren'),
      file,
    )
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
