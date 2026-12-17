import { useState, useSyncExternalStore } from 'react'
import { toast } from '@/components/ui/toast'
import * as m from '@/paraglide/messages'
import type {
  InvoicePdfDownload,
  InvoicePdfPrint,
  PdfPrintOutcome,
} from './generation-contract'
import { pdfFailureMessage } from './invoice-generation-state'

/** A rendered PDF waiting for the business to print or download it. */
export type PreparedPdf = {
  bytes: Uint8Array
  filename: string
  title: string
  description: string
}

const subscribeToNothing = () => () => {}

/**
 * Whether Print is offered. Server and hydration markup stay download-only;
 * the device is only inspected in the browser.
 */
export function usePdfPrintAvailable(print: InvoicePdfPrint): boolean {
  return useSyncExternalStore(
    subscribeToNothing,
    print.isAvailable,
    () => false,
  )
}

function reportPrintFailure(description: string) {
  toast.add({ title: m.pdf_print_failed(), description, type: 'error' })
}

/** Prints through the share menu; a failure is reported as a toast, a dismissal is not. */
export async function printPdf(
  print: InvoicePdfPrint,
  bytes: Uint8Array,
  filename: string,
): Promise<PdfPrintOutcome | 'failed'> {
  try {
    return await print.print(bytes, filename)
  } catch (error) {
    reportPrintFailure(pdfFailureMessage(error))
    return 'failed'
  }
}

/** Print and Download for an already rendered PDF, reporting their failures. */
export function usePreparedPdfDelivery(
  download: InvoicePdfDownload,
  print: InvoicePdfPrint,
) {
  const [busy, setBusy] = useState(false)

  async function printPrepared(pdf: PreparedPdf) {
    setBusy(true)
    try {
      const outcome = await printPdf(print, pdf.bytes, pdf.filename)
      // The tap was just made, so a refusal here cannot be cured by another tap.
      if (outcome === 'needs-gesture') reportPrintFailure(m.pdf_error_share())
    } finally {
      setBusy(false)
    }
  }

  function downloadPrepared(pdf: PreparedPdf) {
    try {
      download(pdf.bytes, pdf.filename)
    } catch (error) {
      toast.add({
        title: m.archive_download_failed(),
        description: pdfFailureMessage(error),
        type: 'error',
      })
    }
  }

  return { busy, printPrepared, downloadPrepared }
}

export type PreparedPdfDelivery = ReturnType<typeof usePreparedPdfDelivery>
