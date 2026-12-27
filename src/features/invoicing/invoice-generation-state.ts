import { useEffect, useRef, useState } from 'react'
import { getApplicationResetGeneration } from '@/lib/application-reset-generation'

import type {
  EntryLanguage,
  InvoiceValidationInput,
} from './validation-contract'
import type { BusinessProfileVersion } from './profile-contract'
import type {
  InvalidInvoiceOutcome,
  InvoiceDocument,
  InvoiceGeneration,
  InvoicePdfDownload,
} from './generation-contract'
import { InvoicePdfFailure } from './generation-contract'
import { InvoiceArchiveFailure } from './invoice-archive-contract'
import type {
  InvoiceArchive,
  InvoiceRecord,
  RecordCreation,
} from './invoice-archive-contract'
import { validationMessage } from './validation-feedback'
import type { PreparedPdf } from './pdf-delivery-state'
import { toast } from '@/components/ui/toast'
import * as m from '@/paraglide/messages'
import { useOptionalPwa } from '@/features/pwa/PwaProvider'
import { runPwaCriticalOperation } from '@/features/pwa/pwa-critical-operations'

const unchangedExportGeneration = () => 0

export function pdfFailureMessage(error: unknown): string {
  if (!(error instanceof InvoicePdfFailure)) return m.pdf_error_unexpected()
  switch (error.reason) {
    case 'unavailable':
      return m.pdf_error_unavailable()
    case 'share':
      return m.pdf_error_share()
    case 'characters':
      return m.pdf_error_characters()
    case 'business-name':
      return m.pdf_error_business_name()
    case 'service':
      return m.pdf_error_service()
    case 'addresses':
      return m.pdf_error_addresses()
    case 'subject':
      return m.pdf_error_subject()
    case 'description':
      return m.pdf_error_description()
    case 'positions':
      return m.pdf_error_positions()
    case 'invoice':
      return m.pdf_error_invoice()
  }
}

/** The archive operations Create and Save rely on. */
export type InvoiceArchiveAccess = {
  recordCreation: (
    document: InvoiceDocument,
    profileVersionId: string,
  ) => Promise<RecordCreation>
  markIssued: (number: string, version: number) => Promise<InvoiceRecord | null>
  pdfFilename: InvoiceArchive['pdfFilename']
}

function validationFailureMessages(result: InvalidInvoiceOutcome): string {
  const messages = [
    ...result.profileFailures.map((issue) =>
      validationMessage('profile', issue),
    ),
    ...result.invoiceFailures.map((issue) =>
      validationMessage('invoice', issue),
    ),
  ]
  return [...new Set(messages)].join(' ')
}

function archivedDescription(creation: RecordCreation): string {
  return creation.status === 'unchanged'
    ? m.invoice_archived_unchanged({ version: creation.version.version })
    : creation.kind === 'new'
      ? m.invoice_archived_new()
      : m.invoice_archived_version({ version: creation.version.version })
}

/** UI-facing operation; supplied domain and download capabilities remain selected at composition. */
export function useInvoiceGeneration(
  generation: InvoiceGeneration,
  download: InvoicePdfDownload,
  archive: InvoiceArchiveAccess,
  getExportGeneration: () => number = unchangedExportGeneration,
) {
  const [isGenerating, setIsGenerating] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [failure, setFailure] = useState<unknown>(null)
  const pwa = useOptionalPwa()
  const owner = useRef({ active: true, request: 0 })
  useEffect(() => {
    const current = owner.current
    current.active = true
    return () => {
      current.active = false
      current.request++
    }
  }, [])

  /**
   * Runs one request. A newer request, departure or destructive reset cancels
   * it; ordinary edits do not abandon a snapshot. Failures are kept for
   * diagnostics (including cause) and reported, never turned into success.
   */
  async function runRequest<TResult extends string>(
    setBusy: (busy: boolean) => void,
    failedTitle: () => string,
    work: (current: () => boolean) => Promise<TResult | 'canceled' | 'failed'>,
  ): Promise<TResult | 'canceled' | 'failed'> {
    const request = ++owner.current.request
    const reset = getApplicationResetGeneration()
    const exportGeneration = getExportGeneration()
    const current = () =>
      owner.current.active &&
      owner.current.request === request &&
      reset === getApplicationResetGeneration() &&
      exportGeneration === getExportGeneration()
    setBusy(true)
    setFailure(null)
    try {
      return await runPwaCriticalOperation(() => work(current))
    } catch (error) {
      if (!current()) return 'canceled'
      setFailure(error)
      toast.add({
        title:
          error instanceof InvoiceArchiveFailure
            ? m.invoice_archive_failed()
            : failedTitle(),
        description:
          error instanceof InvoiceArchiveFailure
            ? error.message
            : pdfFailureMessage(error),
        type: 'error',
      })
      return 'failed'
    } finally {
      if (owner.current.active && owner.current.request === request)
        setBusy(false)
    }
  }

  /** Validates and archives the invoice; invalid input is reported and archives nothing. */
  async function archiveValidated(
    profile: BusinessProfileVersion,
    invoice: InvoiceValidationInput,
    language: EntryLanguage,
    current: () => boolean,
    failedTitle: () => string,
  ): Promise<
    | { document: InvoiceDocument; creation: RecordCreation }
    | 'canceled'
    | 'failed'
  > {
    const result = await generation.validate(profile.profile, invoice, language)
    if (!current()) return 'canceled'
    if (result.status === 'invalid') {
      setFailure(result)
      toast.add({
        title: failedTitle(),
        description: validationFailureMessages(result),
        type: 'error',
      })
      return 'failed'
    }
    const creation = await archive.recordCreation(result.document, profile.id)
    return { document: result.document, creation }
  }

  /** A delivered PDF stays delivered; a failure to record that is reported, never hidden. */
  async function markIssued(creation: RecordCreation) {
    try {
      await archive.markIssued(creation.record.number, creation.version.version)
    } catch (error) {
      if (!(error instanceof InvoiceArchiveFailure)) throw error
      toast.add({
        title: m.archive_issue_marker_failed(),
        description: error.message,
        type: 'error',
      })
    }
  }

  /**
   * Validate, archive, then render: a render failure still leaves the archived
   * version. With `presentForPrint`, the Issued PDF is handed over instead of
   * downloaded, without the download's toast and notification.
   */
  function generate(
    profile: BusinessProfileVersion,
    invoice: InvoiceValidationInput,
    language: EntryLanguage,
    presentForPrint?: (pdf: PreparedPdf) => void,
  ) {
    return runRequest(
      setIsGenerating,
      m.invoice_pdf_failed,
      async (current) => {
        const archived = await archiveValidated(
          profile,
          invoice,
          language,
          current,
          m.invoice_pdf_failed,
        )
        if (typeof archived === 'string') return archived
        const { document, creation } = archived
        const bytes = await generation.render(document)
        if (!current()) return 'canceled'
        const filename = archive.pdfFilename(creation.version, (parts) =>
          m.pdf_filename(parts, { locale: language }),
        )
        if (presentForPrint) {
          await markIssued(creation)
          presentForPrint({
            bytes,
            filename,
            title: m.invoice_created_title({
              number: creation.record.number,
            }),
            description: archivedDescription(creation),
          })
          return 'created'
        }
        download(bytes, filename)
        // Before the toast: the editor starts the next invoice once this
        // returns, and must not clear what is typed after the toast.
        await markIssued(creation)
        toast.add({
          title: m.invoice_pdf_created(),
          description: `${archivedDescription(creation)} ${m.invoice_pdf_downloaded()}`,
          type: 'success',
        })
        void pwa?.reportPdfExport(filename)
        return 'created'
      },
    )
  }

  /** Save: validate and archive without rendering, downloading or issuing a PDF. */
  function archiveWithoutPdf(
    profile: BusinessProfileVersion,
    invoice: InvoiceValidationInput,
    language: EntryLanguage,
  ) {
    return runRequest(setIsSaving, m.invoice_save_failed, async (current) => {
      const archived = await archiveValidated(
        profile,
        invoice,
        language,
        current,
        m.invoice_save_failed,
      )
      if (typeof archived === 'string') return archived
      if (!current()) return 'canceled'
      toast.add({
        title: m.invoice_saved(),
        description: archivedDescription(archived.creation),
        type: 'success',
      })
      return 'archived'
    })
  }

  return { generate, archiveWithoutPdf, isGenerating, isSaving, failure }
}
