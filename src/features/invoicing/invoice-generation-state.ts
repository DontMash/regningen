import { useEffect, useRef, useState } from 'react'
import { getApplicationResetGeneration } from '@/lib/application-reset-generation'

import type {
  BusinessProfileDraft,
  EntryLanguage,
  InvoiceValidationInput,
} from './validation-contract'
import type {
  InvalidInvoiceOutcome,
  InvoiceDocument,
  InvoiceGeneration,
  InvoicePdfDownload,
} from './generation-contract'
import { InvoicePdfFailure } from './generation-contract'
import { InvoiceArchiveFailure } from './invoice-archive-contract'
import type { InvoiceRecord, RecordCreation } from './invoice-archive-contract'
import { validationMessage } from './validation-feedback'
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

export type InvoiceIssuance = {
  recordCreation: (
    document: InvoiceDocument,
    profileVersionId: string,
  ) => Promise<RecordCreation>
  currentProfileVersionId: () => Promise<string | null>
  markIssued: (number: string, version: number) => Promise<InvoiceRecord | null>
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
  getExportGeneration: () => number = unchangedExportGeneration,
  issuance?: InvoiceIssuance,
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

  /** A delivered PDF stays delivered; a failure to record that is reported, never hidden. */
  async function markIssued(creation: RecordCreation) {
    if (!issuance) return
    try {
      await issuance.markIssued(
        creation.record.number,
        creation.version.version,
      )
    } catch (error) {
      if (!(error instanceof InvoiceArchiveFailure)) throw error
      toast.add({
        title: m.archive_issue_marker_failed(),
        description: error.message,
        type: 'error',
      })
    }
  }

  async function generate(
    profile: BusinessProfileDraft,
    invoice: InvoiceValidationInput,
    language: EntryLanguage,
  ) {
    const request = ++owner.current.request
    const reset = getApplicationResetGeneration()
    const exportGeneration = getExportGeneration()
    // Ordinary edits do not abandon a snapshot. Departure and destructive resets do.
    const current = () =>
      owner.current.active &&
      owner.current.request === request &&
      reset === getApplicationResetGeneration() &&
      exportGeneration === getExportGeneration()
    setIsGenerating(true)
    setFailure(null)
    let creation: RecordCreation | null = null
    try {
      return await runPwaCriticalOperation(async () => {
        const result = await generation.generate(
          profile,
          invoice,
          language,
          issuance
            ? {
                onValidated: async (document) => {
                  const profileVersionId =
                    (await issuance.currentProfileVersionId()) ?? ''
                  creation = await issuance.recordCreation(
                    document,
                    profileVersionId,
                  )
                },
              }
            : undefined,
        )
        if (!current()) return 'canceled' as const
        if (result.status === 'invalid') {
          setFailure(result)
          toast.add({
            title: m.invoice_pdf_failed(),
            description: validationFailureMessages(result),
            type: 'error',
          })
          return 'failed' as const
        }
        const version = creation?.version.version ?? 1
        let filename: string = m.pdf_filename(
          {
            number: result.number.replace(/[^a-zA-Z0-9_-]/g, '_'),
            date: result.date,
          },
          { locale: language },
        )
        if (version > 1)
          filename = filename.replace(/\.pdf$/i, `-v${version}.pdf`)
        download(result.bytes, filename)
        toast.add({
          title: m.invoice_pdf_created(),
          description: creation
            ? `${archivedDescription(creation)} ${m.invoice_pdf_downloaded()}`
            : m.invoice_pdf_downloaded(),
          type: 'success',
        })
        void pwa?.reportPdfExport(filename)
        if (creation) await markIssued(creation)
        return 'created' as const
      })
    } catch (error) {
      if (!current()) return 'canceled' as const
      // Preserve the original failure (including cause) for diagnostics; unknown
      // defects remain failed operations, never a successful fallback document.
      setFailure(error)
      toast.add({
        title:
          error instanceof InvoiceArchiveFailure
            ? m.invoice_archive_failed()
            : m.invoice_pdf_failed(),
        description:
          error instanceof InvoiceArchiveFailure
            ? error.message
            : pdfFailureMessage(error),
        type: 'error',
      })
      return 'failed' as const
    } finally {
      if (owner.current.active && owner.current.request === request)
        setIsGenerating(false)
    }
  }

  async function archiveWithoutPdf(
    profile: BusinessProfileDraft,
    invoice: InvoiceValidationInput,
    language: EntryLanguage,
  ) {
    if (!issuance)
      throw new Error(
        'useInvoiceGeneration: archiveWithoutPdf requires an issuance',
      )
    const request = ++owner.current.request
    const reset = getApplicationResetGeneration()
    const exportGeneration = getExportGeneration()
    const current = () =>
      owner.current.active &&
      owner.current.request === request &&
      reset === getApplicationResetGeneration() &&
      exportGeneration === getExportGeneration()
    setIsSaving(true)
    setFailure(null)
    try {
      return await runPwaCriticalOperation(async () => {
        const result = await generation.validate(profile, invoice, language)
        if (!current()) return 'canceled' as const
        if (result.status === 'invalid') {
          setFailure(result)
          toast.add({
            title: m.invoice_save_failed(),
            description: validationFailureMessages(result),
            type: 'error',
          })
          return 'failed' as const
        }
        const profileVersionId =
          (await issuance.currentProfileVersionId()) ?? ''
        const creation = await issuance.recordCreation(
          result.document,
          profileVersionId,
        )
        if (!current()) return 'canceled' as const
        toast.add({
          title: m.invoice_saved(),
          description: archivedDescription(creation),
          type: 'success',
        })
        return 'archived' as const
      })
    } catch (error) {
      if (!current()) return 'canceled' as const
      setFailure(error)
      toast.add({
        title:
          error instanceof InvoiceArchiveFailure
            ? m.invoice_archive_failed()
            : m.invoice_save_failed(),
        description:
          error instanceof InvoiceArchiveFailure
            ? error.message
            : pdfFailureMessage(error),
        type: 'error',
      })
      return 'failed' as const
    } finally {
      if (owner.current.active && owner.current.request === request)
        setIsSaving(false)
    }
  }

  return { generate, archiveWithoutPdf, isGenerating, isSaving, failure }
}
