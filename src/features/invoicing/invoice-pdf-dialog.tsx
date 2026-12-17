import { useState, useSyncExternalStore } from 'react'
import { IconDownload, IconPrinter } from '@tabler/icons-react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'
import * as m from '@/paraglide/messages'
import type { InvoicePdfDownload, InvoicePdfPrint } from './generation-contract'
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

/** Print fails with a toast; a dismissed share menu is not a failure. */
export async function printPdf(
  print: InvoicePdfPrint,
  bytes: Uint8Array,
  filename: string,
) {
  try {
    return await print.print(bytes, filename)
  } catch (error) {
    toast.add({
      title: m.pdf_print_failed(),
      description: pdfFailureMessage(error),
      type: 'error',
    })
    return 'failed'
  }
}

/**
 * Offers Print and Download for a PDF that is already rendered. It stays open
 * after either action, so the business can print again or also download.
 */
export function InvoicePdfDialog({
  pdf,
  onClose,
  download,
  print,
}: {
  pdf: PreparedPdf | null
  onClose: () => void
  download: InvoicePdfDownload
  print: InvoicePdfPrint
}) {
  const [busy, setBusy] = useState(false)

  async function printPrepared() {
    if (!pdf) return
    setBusy(true)
    try {
      const outcome = await printPdf(print, pdf.bytes, pdf.filename)
      // The tap was just made, so a refusal here cannot be cured by another dialog.
      if (outcome === 'needs-gesture')
        toast.add({
          title: m.pdf_print_failed(),
          description: m.pdf_error_share(),
          type: 'error',
        })
    } finally {
      setBusy(false)
    }
  }

  function downloadPrepared() {
    if (!pdf) return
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

  return (
    <AlertDialog
      open={pdf !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{pdf?.title}</AlertDialogTitle>
          <AlertDialogDescription>{pdf?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.common_close()}</AlertDialogCancel>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={downloadPrepared}
          >
            <IconDownload data-icon="inline-start" />
            {m.pdf_download()}
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => void printPrepared()}
          >
            <IconPrinter data-icon="inline-start" />
            {m.pdf_print()}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
